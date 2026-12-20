"use client";

import { useActionState, useId, useState } from "react";

import { FormMessage, SubmitButton } from "@/components/forms/form-parts";
import type { FormAction } from "@/components/leads/types";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ALERT_KIND_LABELS, TEMPLATE_BODY_MAX, type TemplateKind } from "@/lib/actions/domain";
import {
  DEFAULT_MESSAGE_TEMPLATES,
  fillTemplate,
  MESSAGE_FIELD_LABELS,
  SAMPLE_MESSAGE_VALUES,
  TEMPLATE_FIELDS,
  templateBodyProblem,
} from "@/lib/actions/messages";
import { type ActionState, initialActionState, settledAction } from "@/lib/forms";

/**
 * Um modelo de mensagem (Configurações → Ações; só o dono salva, save_message_template): o texto,
 * os campos aceitos e a prévia com valores fictícios, que muda enquanto a pessoa digita. "Voltar
 * ao texto padrão" manda o corpo vazio (o banco apaga a linha). A mensagem nunca sai sozinha: o
 * texto só vai pronto para o WhatsApp do próprio aparelho.
 */
export function TemplateForm({
  kind,
  body,
  version,
  isDefault,
  academyName,
  action,
}: {
  kind: TemplateKind;
  body: string;
  version: number;
  isDefault: boolean;
  academyName: string;
  action: FormAction;
}) {
  const [state, formAction] = useActionState<ActionState, FormData>(
    settledAction(action, ["kind", "body"]),
    initialActionState,
  );
  const [reset, resetAction] = useActionState<ActionState, FormData>(
    settledAction(action),
    initialActionState,
  );
  const [text, setText] = useState(body);
  const id = useId();
  const problem = text.trim() === "" ? null : templateBodyProblem(kind, text);
  const errors = state.fieldErrors?.body ?? (problem ? [problem] : undefined);
  const preview = fillTemplate(text.trim() === "" ? DEFAULT_MESSAGE_TEMPLATES[kind] : text, {
    ...SAMPLE_MESSAGE_VALUES,
    academia: academyName,
  });
  const fields = TEMPLATE_FIELDS[kind];

  return (
    <div className="grid gap-4">
      <form
        action={formAction}
        noValidate
        aria-label={`Mensagem: ${ALERT_KIND_LABELS[kind]}`}
        className="grid gap-4"
      >
        <input type="hidden" name="kind" value={kind} />
        <FormMessage state={state} />
        <div className="grid gap-1.5">
          <Label htmlFor={`${id}-body`}>Texto da mensagem</Label>
          <Textarea
            id={`${id}-body`}
            name="body"
            rows={4}
            maxLength={TEMPLATE_BODY_MAX}
            value={text}
            onChange={(e) => setText(e.target.value)}
            aria-invalid={errors?.length ? true : undefined}
            aria-describedby={`${id}-hint${errors?.length ? ` ${id}-error` : ""}`}
          />
          <p id={`${id}-hint`} className="text-muted-foreground text-xs">
            {text.length} de {TEMPLATE_BODY_MAX} caracteres.{" "}
            {isDefault ? "Texto padrão do app." : `Versão ${version}.`}
          </p>
          {errors?.length ? (
            <p id={`${id}-error`} className="text-destructive text-xs">
              {errors.join(" ")}
            </p>
          ) : null}
        </div>

        <div className="grid gap-1">
          <p className="text-sm font-semibold">Campos que você pode usar</p>
          <ul className="text-muted-foreground grid gap-0.5 text-sm">
            {fields.map((f) => (
              <li key={f}>
                <code className="text-foreground font-semibold">{`{${f}}`}</code>:{" "}
                {MESSAGE_FIELD_LABELS[f]}
              </li>
            ))}
          </ul>
        </div>

        <figure className="grid gap-1.5">
          <figcaption className="text-sm font-semibold">Prévia, com dados de exemplo</figcaption>
          <p className="bg-success-soft/60 rounded-2xl rounded-bl-md px-4 py-3 text-sm text-pretty break-words whitespace-pre-line">
            {preview}
          </p>
        </figure>

        <SubmitButton pendingLabel="Salvando…" className="justify-self-start" disabled={!!problem}>
          Salvar mensagem
        </SubmitButton>
      </form>

      {isDefault ? null : (
        <form action={resetAction} className="grid gap-2">
          <input type="hidden" name="kind" value={kind} />
          <input type="hidden" name="body" value="" />
          <SubmitButton
            variant="ghost"
            pendingLabel="Voltando…"
            className="text-muted-foreground justify-self-start px-3"
          >
            Voltar ao texto padrão
          </SubmitButton>
          <FormMessage state={reset} />
        </form>
      )}
    </div>
  );
}

/** O mesmo modelo só para leitura (o admin vê, só o dono muda). */
export function TemplateView({
  kind,
  body,
  academyName,
}: {
  kind: TemplateKind;
  body: string;
  academyName: string;
}) {
  return (
    <figure className="grid gap-1.5">
      <figcaption className="text-muted-foreground text-sm">
        Prévia de “{ALERT_KIND_LABELS[kind]}”, com dados de exemplo
      </figcaption>
      <p className="bg-success-soft/60 rounded-2xl rounded-bl-md px-4 py-3 text-sm text-pretty break-words whitespace-pre-line">
        {fillTemplate(body, { ...SAMPLE_MESSAGE_VALUES, academia: academyName })}
      </p>
    </figure>
  );
}
