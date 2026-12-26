"use client";

import { ArrowLeft, Eye, TriangleAlert } from "lucide-react";
import { type FormEvent, useActionState, useEffect, useRef, useState } from "react";

import {
  CancelButton,
  Field,
  focusReply,
  FormMessage,
  SubmitButton,
} from "@/components/forms/form-parts";
import { TextareaField } from "@/components/forms/textarea-field";
import { Button } from "@/components/ui/button";
import { contractTextSchema, marksOf } from "@/features/contract/schemas";
import {
  cleanInvisibleChars,
  CONTRACT_CHANGE_MAX,
  CONTRACT_TITLE_MAX,
  type DraftMark,
} from "@/lib/contract/domain";
import { type ActionState, initialActionState, settledAction } from "@/lib/forms";

import { ContractText } from "./contract-text";

type Draft = { title: string; body: string; changeSummary: string };

const academies = (n: number) => (n === 1 ? "1 academia" : `${n} academias`);

/** O que a publicação faz com quem já usa, dito antes de publicar. */
function effectText({ stopped, notified }: { stopped: number; notified: number }): string {
  const parts = [
    ...(stopped > 0
      ? [
          `${academies(stopped)} sem nenhum aceite: o dono vê o contrato no lugar do painel até aceitar.`,
        ]
      : []),
    ...(notified > 0
      ? [
          `${academies(notified)} com uma versão anterior aceita: o dono vê uma faixa, e nada para de funcionar.`,
        ]
      : []),
  ];
  return parts.length > 0
    ? parts.join(" ")
    : "Nenhuma academia precisa aceitar agora: o contrato vale para quem não está em piloto, suspenso ou encerrado.";
}

/** As marcas achadas, com a linha de cada uma. */
function MarkList({ marks }: { marks: readonly DraftMark[] }) {
  return (
    <ul className="grid max-h-64 gap-1.5 overflow-y-auto" tabIndex={0} aria-label="Marcas achadas">
      {marks.map((m, i) => (
        <li key={i} className="break-words">
          <strong className="font-bold">{m.mark}</strong> em: {m.line}
        </li>
      ))}
    </ul>
  );
}

const invisibleText = (n: number) =>
  n === 1
    ? "1 caractere invisível saiu do texto. Ele não aparece na tela, e nada do que se lê mudou."
    : `${n} caracteres invisíveis saíram do texto. Eles não aparecem na tela, e nada do que se lê mudou.`;

/**
 * Publicar uma versão do contrato em duas etapas: escrever e conferir a prévia, que é o texto exato que o dono vai ler.
 * O texto fica na tela em qualquer erro.
 */
export function PublishContractForm({
  action,
  version,
  title,
  effect,
}: {
  action: (prev: ActionState, formData: FormData) => Promise<ActionState>;
  /** O número da próxima versão. */
  version: number;
  /** O título da versão em vigor, para não digitar de novo. */
  title: string;
  effect: { stopped: number; notified: number };
}) {
  const [draft, setDraft] = useState<Draft>({ title, body: "", changeSummary: "" });
  const [preview, setPreview] = useState<Draft | null>(null);
  const [removed, setRemoved] = useState(0);
  const [errors, setErrors] = useState<Record<string, string[] | undefined>>({});
  const [state, formAction, pending] = useActionState<ActionState, FormData>(
    settledAction(action),
    initialActionState,
  );
  const heading = useRef<HTMLHeadingElement>(null);
  const editor = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (preview) focusReply(heading.current);
  }, [preview]);
  useEffect(() => {
    const field = editor.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
    if (field) focusReply(null, field);
  }, [errors]);

  const change = (key: keyof Draft) => (event: { currentTarget: { value: string } }) => {
    const { value } = event.currentTarget;
    setDraft((d) => ({ ...d, [key]: value }));
  };

  function check(event: FormEvent) {
    event.preventDefault();
    // Sai antes da prévia: ela mostra o que vai ser publicado.
    const [cleanTitle, cleanBody, cleanChange] = [
      cleanInvisibleChars(draft.title),
      cleanInvisibleChars(draft.body),
      cleanInvisibleChars(draft.changeSummary),
    ];
    const clean = { title: cleanTitle.text, body: cleanBody.text, changeSummary: cleanChange.text };
    const count = cleanTitle.removed + cleanBody.removed + cleanChange.removed;
    if (count > 0) setDraft(clean);
    setRemoved(count);
    const parsed = contractTextSchema.safeParse({ ...clean, version });
    if (!parsed.success) {
      const next: Record<string, string[]> = {};
      for (const issue of parsed.error.issues)
        (next[String(issue.path[0])] ??= []).push(issue.message);
      setErrors(next);
      return;
    }
    setErrors({});
    setPreview(parsed.data);
  }

  if (preview) {
    const marks = marksOf(preview);
    const never = marks.filter((m) => m.never);
    const formatting = marks.filter((m) => !m.never);
    const back = (
      <CancelButton
        className="h-11 rounded-full px-4"
        disabled={pending}
        onClick={() => setPreview(null)}
      >
        <ArrowLeft aria-hidden />
        Voltar e corrigir
      </CancelButton>
    );
    return (
      <form action={formAction} noValidate className="grid gap-5">
        <input type="hidden" name="version" value={version} />
        <input type="hidden" name="title" value={preview.title} />
        <input type="hidden" name="body" value={preview.body} />
        <input type="hidden" name="changeSummary" value={preview.changeSummary} />
        <div className="grid gap-1">
          <h3 ref={heading} tabIndex={-1} className="text-lg font-extrabold outline-none">
            Prévia da versão {version}
          </h3>
          <p className="text-muted-foreground text-sm">
            É isto que o dono vai ler, letra por letra.
          </p>
        </div>
        {removed > 0 ? (
          <p
            role="note"
            data-invisible-removed
            className="bg-info-soft rounded-2xl px-4 py-3 text-sm"
          >
            {invisibleText(removed)}
          </p>
        ) : null}
        {never.length > 0 ? (
          <div
            role="alert"
            data-draft-marks
            className="border-destructive/40 grid gap-2 rounded-2xl border px-4 py-3 text-sm"
          >
            <p className="text-destructive flex items-start gap-2 font-bold">
              <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
              Este texto ainda é um rascunho e não pode ser publicado
            </p>
            <MarkList marks={never} />
          </div>
        ) : null}
        {version > 1 ? (
          <div className="grid gap-1 text-sm">
            <p className="font-bold">O que mudou</p>
            <p className="break-words whitespace-pre-line">{preview.changeSummary}</p>
          </div>
        ) : null}
        <div className="border-border grid gap-4 rounded-2xl border p-4 sm:p-6">
          <p className="text-xl font-extrabold break-words">{preview.title}</p>
          <ContractText body={preview.body} />
        </div>
        {never.length > 0 ? (
          <div>{back}</div>
        ) : (
          <>
            {formatting.length > 0 ? (
              <div
                data-format-marks
                className="bg-warning-soft grid gap-2 rounded-2xl px-4 py-3 text-sm"
              >
                <p className="font-bold">
                  Achei marcas de formatação. O dono vai ver os símbolos assim:
                </p>
                <MarkList marks={formatting} />
                <label className="flex min-h-11 cursor-pointer items-center gap-3 text-base">
                  <input
                    type="checkbox"
                    name="confirmMarks"
                    value="on"
                    required
                    className="accent-primary size-6 shrink-0"
                  />
                  São de propósito.
                </label>
              </div>
            ) : null}
            <p role="note" className="bg-warning-soft rounded-2xl px-4 py-3 text-sm text-pretty">
              <strong className="font-bold">Publicou, não dá para editar nem apagar.</strong> Para
              corrigir, só publicando outra versão. {effectText(effect)}
            </p>
            <FormMessage state={state} />
            <label className="flex min-h-11 cursor-pointer items-center gap-3 text-base">
              <input
                type="checkbox"
                name="confirm"
                value="on"
                required
                className="accent-primary size-6 shrink-0"
              />
              Conferi o texto inteiro, e o advogado aprovou.
            </label>
            <div className="flex flex-wrap items-center gap-3">
              <SubmitButton variant="action" pendingLabel="Publicando…" sending={pending}>
                Publicar a versão {version}
              </SubmitButton>
              {back}
            </div>
          </>
        )}
      </form>
    );
  }

  return (
    <form ref={editor} onSubmit={check} noValidate className="grid gap-5">
      <Field
        name="title"
        label="Título"
        maxLength={CONTRACT_TITLE_MAX}
        autoComplete="off"
        required
        value={draft.title}
        onChange={change("title")}
        errors={errors.title}
      />
      <TextareaField
        name="body"
        label="Texto do contrato"
        hint="Cole o texto aprovado pelo advogado, sem os avisos de rascunho e sem colchetes para preencher. Ele aparece como está aqui: negrito e tabela não passam."
        rows={14}
        required
        value={draft.body}
        onChange={change("body")}
        errors={errors.body}
      />
      {version > 1 ? (
        <TextareaField
          name="changeSummary"
          label="O que mudou"
          hint={`Em português simples, até ${CONTRACT_CHANGE_MAX} letras. É a primeira coisa que o dono lê.`}
          maxLength={CONTRACT_CHANGE_MAX}
          rows={4}
          required
          value={draft.changeSummary}
          onChange={change("changeSummary")}
          errors={errors.changeSummary}
        />
      ) : null}
      <div>
        <Button type="submit" className="h-11 rounded-full px-5">
          <Eye aria-hidden />
          Ver a prévia
        </Button>
      </div>
    </form>
  );
}
