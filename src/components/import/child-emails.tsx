"use client";

import { LoaderCircle } from "lucide-react";
import { useId } from "react";

import { useFormError } from "@/components/forms/form-parts";
import { ImportNote } from "@/components/import/import-parts";
import type { ImportPreviewState } from "@/features/students/import-actions";
import { initialActionState } from "@/lib/forms";

/**
 * A pergunta do e-mail na linha da criança, uma vez para a planilha inteira (Sprint 16). Criança não tem conta: com uma
 * coluna só de e-mail, o da linha dela costuma ser o da mãe. Marcada, a prévia é pedida de novo, já com ele no responsável.
 */
export function ChildEmailsQuestion({
  count,
  moved,
  left,
  pending,
  disabled,
  error,
  onChange,
}: {
  /** Quantas crianças da planilha estão assim. */
  count: number;
  /** O e-mail já está na ficha do responsável, nas linhas da tela. */
  moved: boolean;
  /** Em alguma linha ele não saiu da criança: o responsável teria mais de um. */
  left: boolean;
  /** A prévia nova está a caminho. */
  pending: boolean;
  disabled: boolean;
  /** A resposta com erro do último pedido da caixa, ou null. */
  error: ImportPreviewState | null;
  onChange: (moved: boolean) => void;
}) {
  const id = useId();
  const { message } = useFormError(error ?? initialActionState);
  if (count === 0) return null;
  return (
    <ImportNote
      as="div"
      role="group"
      aria-labelledby={id}
      tone={moved ? "info" : "warning"}
      data-import-child-emails
    >
      <div className="grid gap-1">
        <p id={id}>
          {count === 1 ? "Em 1 criança" : `Em ${count.toLocaleString("pt-BR")} crianças`}, o e-mail
          está na coluna do aluno, e o responsável está sem e-mail.
        </p>
        <label className="flex min-h-11 cursor-pointer items-start gap-3 py-3 leading-5 font-semibold">
          {/* Sem `disabled`: o campo que para perde o foco, e a pessoa ficaria sem saber onde está. */}
          <input
            type="checkbox"
            checked={pending ? !moved : moved}
            aria-disabled={pending || disabled}
            onChange={(event) => {
              if (!pending && !disabled) onChange(event.target.checked);
            }}
            className="accent-brand size-5 shrink-0"
          />
          <span className="text-pretty">O e-mail é do responsável: usar na ficha dele</span>
        </label>
        {/* Também depois de marcada: é quando a pessoa acha, nas linhas, o que era da própria criança. */}
        {count > 1 ? (
          <p className="text-xs text-pretty">
            Vale para todas as crianças. Onde o e-mail for da própria criança, apague na planilha e
            envie de novo.
          </p>
        ) : null}
        <p aria-live="polite" className="text-xs text-pretty">
          {pending ? (
            <span className="inline-flex items-center gap-1.5">
              <LoaderCircle className="size-3.5 animate-spin" aria-hidden />
              Conferindo a planilha de novo…
            </span>
          ) : moved ? (
            `Nas linhas abaixo, o e-mail já está na ficha do responsável${left ? ", menos onde ele teria mais de um" : ""}. Se trocar a planilha, a pergunta volta, desmarcada.`
          ) : (
            "Criança não tem conta. Quem é convidado para o portal é o responsável, pelo e-mail da ficha dele."
          )}
        </p>
        {message}
      </div>
    </ImportNote>
  );
}
