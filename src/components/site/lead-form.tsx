"use client";

// Formulário "Agendar aula experimental" do site público (plano 07, seção 4.3).
//
// CONTRATO COM A FRENTE APP (rota POST /a/[slug]/interesse, src/app/a/[slug]/interesse/route.ts):
// - envio: POST, `application/x-www-form-urlencoded`, para `/a/<slug>/interesse`;
// - campos (nomes exatos):
//     full_name                nome de quem preenche (2 a 120)
//     phone                    telefone com DDD (opcional se houver e-mail)
//     email                    e-mail (opcional se houver telefone)
//     for_minor                "self" (para mim) | "child" (para meu filho ou filha)
//     participant_first_name   só com for_minor=child: primeiro nome da criança (não vai com "self")
//     participant_age          idade de quem vai treinar (3 a 99; "self" exige 18 ou mais)
//     class_id                 uuid de uma turma publicada, ou vazio
//     preferred_period         "morning" | "afternoon" | "evening", ou vazio
//     message                  até 500, com o aviso "não escreva dados de saúde"
//     consent                  "on" (caixa desmarcada por padrão; sem ela o navegador não envia)
//     consent_version          SITE_CONSENT_VERSION de ./legal.ts
//     hp_field                 honeypot (fora da tela, aria-hidden, tabindex=-1); gente deixa vazio
//     started_at               instante da montagem do formulário em ms desde 1970 (relógio do servidor)
//     started_sig              assinatura do servidor do started_at (src/lib/public/form-stamp.ts)
// - sem JavaScript: o navegador posta o formulário nativo e segue o redirecionamento da rota
//   (sucesso: `/a/<slug>/obrigado`; erro: `/a/<slug>?erro=<dados|menor|limite|falha>#agendar`);
// - com JavaScript: o mesmo corpo por fetch, com `Accept: application/json`. A rota pode responder
//   JSON (`{ ok: true }` ou `{ ok: false, error: <código> }`) ou o mesmo redirecionamento; os dois
//   são entendidos por `interpretLeadResponse`. Sucesso sempre vai ao `/obrigado`, que não repete
//   nada do que foi digitado.

import { CircleAlert, LoaderCircle } from "lucide-react";
import Link from "next/link";
import { type FormEvent, useEffect, useId, useRef, useState, useSyncExternalStore } from "react";

import { focusReply } from "@/components/forms/form-parts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { ANSWER_LIMIT_MS } from "@/lib/answer-limit";
import { cn } from "@/lib/utils";

import {
  checkLeadForm,
  interpretLeadResponse,
  isMinorSelf,
  LEAD_AGE_MAX,
  LEAD_AGE_MIN,
  LEAD_CHILD_NAME_MAX,
  LEAD_ERROR_MESSAGES,
  LEAD_MESSAGE_MAX,
  LEAD_NAME_MAX,
  type LeadErrorCode,
  type LeadFormErrors,
  type LeadFormField,
  MINOR_SELF_MESSAGE,
  PERIOD_LABELS,
  PREFERRED_PERIODS,
  remainingErrors,
} from "./lead-form-schema";
import { SITE_CONSENT_TEXT, SITE_CONSENT_VERSION, SITE_HEALTH_WARNING } from "./legal";

/** Ordem dos campos na tela: o foco vai para o primeiro com erro. */
const FIELD_ORDER: LeadFormField[] = [
  "for_minor",
  "full_name",
  "phone",
  "email",
  "participant_first_name",
  "participant_age",
  "class_id",
  "preferred_period",
  "message",
  "consent",
];

type Status = "idle" | "sending";

const noSubscribe = () => () => {};
const onClient = () => true;
const onServer = () => false;

export function LeadForm({
  slug,
  classOptions,
  startedAt,
  startedSig,
  initialError = null,
}: {
  slug: string;
  classOptions: { id: string; label: string }[];
  /** Instante da montagem no servidor (ms), para `started_at`. */
  startedAt: number;
  /** Assinatura do servidor do instante, para `started_sig`. */
  startedSig: string;
  /** Erro devolvido pela rota no envio sem JavaScript (`?erro=`). */
  initialError?: LeadErrorCode | null;
}) {
  const uid = useId();
  const id = (field: string) => `${uid}-${field}`;
  const formRef = useRef<HTMLFormElement>(null);
  const messageRef = useRef<HTMLDivElement>(null);
  const [errors, setErrors] = useState<LeadFormErrors>({});
  const [formError, setFormError] = useState<LeadErrorCode | null>(initialError);
  // Quantas vezes a mensagem saiu: a segunda igual também leva o foco; a do `?erro=`, com que a página abre, não.
  const [timesShown, setTimesShown] = useState(0);
  const [status, setStatus] = useState<Status>("idle");
  const [forMinor, setForMinor] = useState<string | null>(null);
  const [age, setAge] = useState("");
  const [messageLength, setMessageLength] = useState(0);

  const hydrated = useSyncExternalStore(noSubscribe, onClient, onServer);
  const minorSelf = isMinorSelf(forMinor, age);
  const sending = status === "sending";
  const action = `/a/${slug}/interesse`;
  const privacyHref = `/a/${slug}/privacidade`;

  function focusFirstError(found: LeadFormErrors) {
    const first = FIELD_ORDER.find((field) => found[field]);
    if (!first) return;
    const target =
      first === "for_minor"
        ? formRef.current?.querySelector<HTMLInputElement>('input[name="for_minor"]')
        : document.getElementById(id(first));
    target?.focus();
  }

  /** Os valores atuais do formulário (texto), como no envio. */
  function currentValues(): Record<string, string> {
    const values: Record<string, string> = {};
    if (!formRef.current) return values;
    for (const [key, value] of new FormData(formRef.current)) {
      if (typeof value === "string") values[key] = value;
    }
    return values;
  }

  /** Correção na hora: o erro de um campo some assim que o valor passa (nenhum erro novo aparece). */
  function clearFixedErrors() {
    if (Object.keys(errors).length === 0) return;
    const next = remainingErrors(errors, currentValues());
    if (Object.keys(next).length !== Object.keys(errors).length) setErrors(next);
    else if (Object.entries(next).some(([field, text]) => errors[field as LeadFormField] !== text))
      setErrors(next);
  }

  /** "Para meu filho ou filha" pelo botão do aviso do menor: marca a opção e leva ao nome da criança. */
  function switchToChild() {
    const radio = formRef.current?.querySelector<HTMLInputElement>(".lead-for-child");
    if (!radio) return;
    radio.checked = true;
    setForMinor("child");
    if (formError === "menor") setFormError(null);
    // Depois da pintura: o campo do nome da criança aparece pelo CSS.
    requestAnimationFrame(() => document.getElementById(id("participant_first_name"))?.focus());
  }

  // Num efeito, a mensagem já está na tela para receber o foco. No requestAnimationFrame ela às vezes ainda não estava
  // (Safari), e a recusa parecia um toque sem resposta: a mensagem nasce no alto, fora da tela.
  useEffect(() => {
    if (timesShown > 0) focusReply(messageRef.current);
  }, [timesShown]);

  function showFormError(code: LeadErrorCode) {
    setFormError(code);
    setTimesShown((n) => n + 1);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending) return;
    const form = event.currentTarget;
    const values: Record<string, string> = {};
    for (const [key, value] of new FormData(form)) {
      if (typeof value === "string") values[key] = value;
    }
    const check = checkLeadForm(values);
    if (!check.ok) {
      if (check.reason === "minor_self") {
        setErrors({});
        showFormError("menor");
        return;
      }
      setErrors(check.errors);
      setFormError(null);
      focusFirstError(check.errors);
      return;
    }
    setErrors({});
    setFormError(null);
    // "Para mim": o primeiro nome da criança não vai (mesmo que tenha sido digitado antes).
    if (values.for_minor !== "child") delete values.participant_first_name;
    setStatus("sending");
    try {
      const response = await fetch(action, {
        method: "POST",
        body: new URLSearchParams(values),
        headers: { Accept: "application/json" },
        credentials: "same-origin",
        cache: "no-store",
        signal: AbortSignal.timeout(ANSWER_LIMIT_MS),
      });
      const isJson = response.headers.get("content-type")?.includes("application/json");
      const json: unknown = isJson ? await response.json().catch(() => undefined) : undefined;
      const outcome = interpretLeadResponse({
        slug,
        status: response.status,
        url: response.url,
        json,
      });
      if (outcome.kind === "success") {
        window.location.assign(outcome.href);
        return;
      }
      setStatus("idle");
      showFormError(outcome.code);
    } catch {
      setStatus("idle");
      showFormError("falha");
    }
  }

  const describedBy = (...ids: (string | false | undefined)[]) =>
    ids.filter(Boolean).join(" ") || undefined;
  const errorText = (field: LeadFormField) =>
    errors[field] ? (
      <p id={id(`${field}-error`)} className="text-destructive flex items-start gap-1.5 text-sm">
        <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
        {errors[field]}
      </p>
    ) : null;
  const invalid = (field: LeadFormField) => (errors[field] ? true : undefined);
  const errorId = (field: LeadFormField) => (errors[field] ? id(`${field}-error`) : undefined);

  const labelClass = "text-base font-semibold";
  const inputClass = "h-12 text-base md:text-base";

  return (
    <form
      ref={formRef}
      method="post"
      action={action}
      // Sem JavaScript, valem as regras nativas do navegador (required); com ele, as mensagens são
      // as do checkLeadForm, ligadas a cada campo.
      noValidate={hydrated}
      onSubmit={handleSubmit}
      onChange={(event) => {
        const target = event.target;
        if (
          target instanceof HTMLInputElement ||
          target instanceof HTMLTextAreaElement ||
          target instanceof HTMLSelectElement
        ) {
          if (target.name === "for_minor") setForMinor(target.value);
          if (target.name === "participant_age") setAge(target.value);
          if (target.name === "message") setMessageLength(target.value.length);
        }
        clearFixedErrors();
      }}
      onBlur={clearFixedErrors}
      aria-busy={sending || undefined}
      className="group/lead relative grid gap-6"
    >
      {formError ? (
        <div
          ref={messageRef}
          tabIndex={-1}
          role="alert"
          className="border-destructive/40 bg-destructive/5 text-destructive focus-visible:ring-destructive/30 flex items-start gap-2 rounded-xl border p-4 text-base outline-none focus-visible:ring-3"
        >
          <CircleAlert className="mt-0.5 size-5 shrink-0" aria-hidden />
          <p>{LEAD_ERROR_MESSAGES[formError]}</p>
        </div>
      ) : null}

      <fieldset className="grid gap-3">
        <legend id={id("for_minor-legend")} className={cn(labelClass, "mb-3")}>
          Para quem é a aula?
        </legend>
        <div
          role="radiogroup"
          aria-labelledby={id("for_minor-legend")}
          aria-required="true"
          aria-invalid={invalid("for_minor")}
          aria-describedby={errorId("for_minor")}
          className="grid gap-3 sm:grid-cols-2"
        >
          {(
            [
              ["self", "Para mim"],
              ["child", "Para meu filho ou filha"],
            ] as const
          ).map(([value, label]) => (
            <label
              key={value}
              htmlFor={id(`for_minor-${value}`)}
              className="border-input has-checked:border-primary has-checked:bg-brand-soft has-focus-visible:ring-ring/50 flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border px-4 py-3 text-base font-semibold has-focus-visible:ring-3"
            >
              <input
                id={id(`for_minor-${value}`)}
                type="radio"
                name="for_minor"
                value={value}
                required
                className={cn(
                  "accent-primary size-5 shrink-0",
                  value === "child" && "lead-for-child",
                )}
              />
              {label}
            </label>
          ))}
        </div>
        {errorText("for_minor")}
      </fieldset>

      <div className="grid gap-2">
        <label htmlFor={id("full_name")} className={labelClass}>
          Seu nome
        </label>
        <Input
          id={id("full_name")}
          name="full_name"
          autoComplete="name"
          maxLength={LEAD_NAME_MAX}
          required
          aria-invalid={invalid("full_name")}
          aria-describedby={describedBy(id("full_name-hint"), errorId("full_name"))}
          className={inputClass}
        />
        <p id={id("full_name-hint")} className="text-muted-foreground text-sm">
          Se a aula for para o seu filho ou filha, escreva o seu nome: quem preenche é o
          responsável.
        </p>
        {errorText("full_name")}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid content-start gap-2">
          <label htmlFor={id("phone")} className={labelClass}>
            Telefone ou WhatsApp
          </label>
          <Input
            id={id("phone")}
            name="phone"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            maxLength={20}
            aria-invalid={invalid("phone")}
            aria-describedby={describedBy(id("contact-hint"), errorId("phone"))}
            className={inputClass}
          />
          {errorText("phone")}
        </div>
        <div className="grid content-start gap-2">
          <label htmlFor={id("email")} className={labelClass}>
            E-mail
          </label>
          <Input
            id={id("email")}
            name="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            maxLength={254}
            aria-invalid={invalid("email")}
            aria-describedby={describedBy(id("contact-hint"), errorId("email"))}
            className={inputClass}
          />
          {errorText("email")}
        </div>
        <p id={id("contact-hint")} className="text-muted-foreground -mt-2 text-sm sm:col-span-2">
          Deixe pelo menos um dos dois, com o DDD no telefone.
        </p>
      </div>

      {/* Só para "meu filho ou filha": o CSS mostra o campo quando a opção está marcada (funciona
          também sem JavaScript). */}
      <div className="hidden gap-2 group-has-[.lead-for-child:checked]/lead:grid">
        <label htmlFor={id("participant_first_name")} className={labelClass}>
          Primeiro nome da criança
        </label>
        <Input
          id={id("participant_first_name")}
          name="participant_first_name"
          autoComplete="off"
          maxLength={LEAD_CHILD_NAME_MAX}
          aria-invalid={invalid("participant_first_name")}
          aria-describedby={describedBy(
            id("participant_first_name-hint"),
            errorId("participant_first_name"),
          )}
          className={inputClass}
        />
        <p id={id("participant_first_name-hint")} className="text-muted-foreground text-sm">
          Só o primeiro nome. O resto a academia combina com você.
        </p>
        {errorText("participant_first_name")}
      </div>

      <div className="grid gap-2 sm:max-w-xs">
        <label htmlFor={id("participant_age")} className={labelClass}>
          Idade de quem vai treinar
        </label>
        <Input
          id={id("participant_age")}
          name="participant_age"
          inputMode="numeric"
          autoComplete="off"
          pattern="[0-9]*"
          maxLength={2}
          required
          aria-invalid={invalid("participant_age") ?? (minorSelf || undefined)}
          aria-describedby={describedBy(
            id("participant_age-hint"),
            errorId("participant_age"),
            minorSelf && id("minor-self"),
          )}
          className={inputClass}
        />
        <p id={id("participant_age-hint")} className="text-muted-foreground text-sm">
          De {LEAD_AGE_MIN} a {LEAD_AGE_MAX} anos.
        </p>
        {errorText("participant_age")}
      </div>
      <div aria-live="polite">
        {minorSelf ? (
          <div className="border-warning/40 bg-warning-soft flex items-start gap-2 rounded-xl border p-4 text-base">
            <CircleAlert className="text-warning mt-0.5 size-5 shrink-0" aria-hidden />
            <div className="grid gap-2">
              <p id={id("minor-self")}>{MINOR_SELF_MESSAGE}</p>
              <button
                type="button"
                onClick={switchToChild}
                className="text-primary focus-visible:ring-ring/50 inline-flex min-h-11 w-fit items-center rounded-lg text-left font-semibold underline underline-offset-4 outline-none focus-visible:ring-3"
              >
                Trocar para “Para meu filho ou filha”
              </button>
            </div>
          </div>
        ) : null}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        {classOptions.length > 0 ? (
          <div className="grid content-start gap-2">
            <label htmlFor={id("class_id")} className={labelClass}>
              Turma de interesse{" "}
              <span className="text-muted-foreground font-normal">(opcional)</span>
            </label>
            <NativeSelect
              id={id("class_id")}
              name="class_id"
              defaultValue=""
              aria-invalid={invalid("class_id")}
              aria-describedby={errorId("class_id")}
              className="h-12 text-base md:text-base"
            >
              <option value="">Ainda não sei</option>
              {classOptions.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </NativeSelect>
            {errorText("class_id")}
          </div>
        ) : null}
        <div className="grid content-start gap-2">
          <label htmlFor={id("preferred_period")} className={labelClass}>
            Melhor período <span className="text-muted-foreground font-normal">(opcional)</span>
          </label>
          <NativeSelect
            id={id("preferred_period")}
            name="preferred_period"
            defaultValue=""
            aria-invalid={invalid("preferred_period")}
            aria-describedby={errorId("preferred_period")}
            className="h-12 text-base md:text-base"
          >
            <option value="">Sem preferência</option>
            {PREFERRED_PERIODS.map((period) => (
              <option key={period} value={period}>
                {PERIOD_LABELS[period]}
              </option>
            ))}
          </NativeSelect>
          {errorText("preferred_period")}
        </div>
      </div>

      <div className="grid gap-2">
        <label htmlFor={id("message")} className={labelClass}>
          Mensagem <span className="text-muted-foreground font-normal">(opcional)</span>
        </label>
        <Textarea
          id={id("message")}
          name="message"
          rows={4}
          maxLength={LEAD_MESSAGE_MAX}
          aria-invalid={invalid("message")}
          aria-describedby={describedBy(id("message-hint"), errorId("message"))}
          className="min-h-28 text-base md:text-base"
        />
        <p
          id={id("message-hint")}
          className="text-muted-foreground flex flex-wrap justify-between gap-x-4 text-sm"
        >
          <span>{SITE_HEALTH_WARNING}</span>
          <span className="tabular-nums">
            Até {LEAD_MESSAGE_MAX} letras
            {messageLength > 0 ? <>, faltam {LEAD_MESSAGE_MAX - messageLength}</> : null}.
          </span>
        </p>
        {errorText("message")}
      </div>

      <div className="grid gap-2">
        <div className="flex items-start gap-3">
          <input
            id={id("consent")}
            type="checkbox"
            name="consent"
            value="on"
            required
            aria-invalid={invalid("consent")}
            aria-describedby={errorId("consent")}
            className="accent-primary mt-0.5 size-6 shrink-0"
          />
          {/* min-h-11: o texto ocupa uma linha só no computador, e a área de toque do aceite
              continua com 44 px (Sprint 10c, A7). */}
          <label htmlFor={id("consent")} className="min-h-11 flex-1 text-base">
            {SITE_CONSENT_TEXT}
          </label>
        </div>
        <p className="pl-9 text-sm">
          <Link
            href={privacyHref}
            target="_blank"
            rel="noopener"
            className="text-primary inline-flex min-h-11 items-center font-semibold underline underline-offset-4"
          >
            Ler o aviso de privacidade (abre em outra aba)
          </Link>
        </p>
        {errorText("consent")}
      </div>

      <input type="hidden" name="consent_version" value={SITE_CONSENT_VERSION} />
      <input type="hidden" name="started_at" value={String(startedAt)} />
      <input type="hidden" name="started_sig" value={startedSig} />
      {/* Honeypot: fora da tela, fora do teclado e escondido de leitor de tela. Gente não preenche;
          robô que preenche recebe a mesma resposta de sucesso e nada é gravado. */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
        <label htmlFor={id("hp_field")}>Não preencha este campo</label>
        <input id={id("hp_field")} type="text" name="hp_field" tabIndex={-1} autoComplete="off" />
      </div>

      <div>
        <Button
          type="submit"
          disabled={sending || minorSelf}
          aria-disabled={sending || minorSelf}
          className="h-12 w-full px-6 text-base font-bold sm:w-auto"
        >
          {sending ? (
            <>
              <LoaderCircle className="animate-spin" aria-hidden />
              Enviando…
            </>
          ) : (
            "Enviar pedido"
          )}
        </Button>
      </div>
    </form>
  );
}
