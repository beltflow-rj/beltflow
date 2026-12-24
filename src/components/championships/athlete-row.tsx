import { ChevronDown, Lock, Pencil, Trash2, Trophy } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { InitialsAvatar } from "@/components/app/app-shell";
import { ConfirmTwice } from "@/components/leads/confirm-twice";
import { BeltChip } from "@/components/students/belt-chip";
import { AGE_DIVISION_LABELS, OPEN_CLASS_LABEL } from "@/lib/championships/domain";
import { cn } from "@/lib/utils";

import { EntryForm } from "./entry-form";
import { EntryStatusPill, PlacementPill } from "./pills";
import { ClearResultForm, ResultForm } from "./result-form";
import type { EntryRowData, FormAction } from "./types";

/** A categoria em texto: "Adulto, Leve", "Master 1, Absoluto". */
export function categoryText(entry: {
  ageDivision: EntryRowData["ageDivision"];
  weightDivision: string;
  isOpenClass: boolean;
}): string {
  const parts = [AGE_DIVISION_LABELS[entry.ageDivision]];
  if (entry.isOpenClass) parts.push(OPEN_CLASS_LABEL);
  else if (entry.weightDivision) parts.push(entry.weightDivision);
  return parts.join(", ");
}

/** Abre e fecha um formulário no próprio lugar (sem JavaScript: `<details>`). */
function Disclosure({
  label,
  icon,
  children,
  className,
}: {
  label: ReactNode;
  icon: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <details className={cn("group/disclosure min-w-0", className)}>
      <summary className="bg-card ring-border hover:bg-muted focus-visible:ring-ring/50 inline-flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-full px-4 text-sm font-semibold ring-1 transition-colors duration-150 outline-none focus-visible:ring-3 [&_svg]:size-4 [&::-webkit-details-marker]:hidden">
        {icon}
        {label}
        <ChevronDown
          className="transition-transform duration-150 group-open/disclosure:rotate-180 motion-reduce:transition-none"
          aria-hidden
        />
      </summary>
      <div className="bg-muted/40 mt-3 rounded-2xl p-4">{children}</div>
    </details>
  );
}

/**
 * Um atleta da academia no evento: nome (leva à ficha), faixa, categoria, situação e resultado.
 * Para quem marca atletas e resultados (`manage`), os controles ficam no próprio lugar: registrar
 * ou mudar o resultado (a partir do primeiro dia do evento, só Inscrito ou Confirmado), apagar o
 * resultado, editar a inscrição e remover (só sem resultado). O banco confere tudo de novo,
 * inclusive o professor só com os alunos das turmas dele.
 */
export function AthleteRow({
  entry,
  studentHref,
  resultsOpen,
  linked = true,
  manage,
}: {
  entry: EntryRowData;
  studentHref: string;
  /** O evento já começou (o resultado pode entrar). */
  resultsOpen: boolean;
  /** Professor sem ficha ligada ao acesso: não muda ninguém, nem os alunos dele. */
  linked?: boolean;
  manage: {
    save: FormAction;
    remove: FormAction;
    record: FormAction;
    clear: FormAction;
  } | null;
}) {
  const result = entry.result;
  const prefix = `entry-${entry.id}`;
  // O banco só aceita resultado de Inscrito ou Confirmado. Quem já tem um continua podendo apagá-lo.
  const canRecord = entry.status === "registered" || entry.status === "confirmed";
  const canResult = resultsOpen && entry.status !== "withdrew" && (canRecord || result !== null);
  const needsEnrollment = resultsOpen && entry.status === "interested";
  // O banco diz, inscrição por inscrição, quem pode mexer (o professor, só nos alunos das turmas
  // dele); sem a marca, só leitura.
  const controls = entry.canManage ? manage : null;
  return (
    <li
      data-entry-id={entry.id}
      className="bg-card shadow-card ring-foreground/[0.06] grid min-w-0 gap-3 rounded-2xl p-4 ring-1 sm:p-5"
    >
      <div className="grid grid-cols-[2.75rem_minmax(0,1fr)] items-start gap-x-3">
        <InitialsAvatar name={entry.studentName} className="size-11" />
        <div className="grid min-w-0 gap-1.5">
          <Link
            href={studentHref}
            className="focus-visible:ring-ring/50 -my-2.5 inline-flex min-h-11 w-fit items-center rounded-md text-[0.9375rem] font-bold break-words underline-offset-4 outline-none hover:underline focus-visible:ring-3"
          >
            {entry.studentName}
          </Link>
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1.5">
            <BeltChip belt={entry.belt} />
            <span className="text-muted-foreground text-sm">{categoryText(entry)}</span>
          </div>
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <EntryStatusPill status={entry.status} />
            {result ? <PlacementPill placement={result.placement} /> : null}
          </div>
          {result?.notes ? (
            <p className="text-muted-foreground text-sm break-words">{result.notes}</p>
          ) : null}
        </div>
      </div>

      {manage && !controls ? (
        // Quem marca atletas mas não pode mexer nesta inscrição (o professor, com aluno de turma de
        // outro professor): a linha diz por que não há controles (UX-M3).
        <p className="text-muted-foreground flex items-start gap-2 text-sm" data-entry-readonly>
          <Lock className="mt-0.5 size-4 shrink-0" aria-hidden />
          {linked
            ? "Aluno de outra turma: só a equipe dele muda."
            : "Você ainda não muda esta inscrição: falta ligar o seu cadastro de professor ao seu acesso."}
        </p>
      ) : null}

      {controls ? (
        <div className="flex min-w-0 flex-wrap items-start gap-2">
          {needsEnrollment ? (
            <p className="text-muted-foreground basis-full text-sm" data-result-needs-enrollment>
              Para registrar o resultado, edite a inscrição e mude para Inscrito ou Confirmado.
            </p>
          ) : null}
          {canResult ? (
            <Disclosure
              icon={<Trophy aria-hidden />}
              label={
                <>
                  {!canRecord
                    ? "Apagar resultado"
                    : result
                      ? "Mudar resultado"
                      : "Registrar resultado"}
                  <span className="sr-only"> de {entry.studentName}</span>
                </>
              }
              className="basis-full"
            >
              <div className="grid gap-2">
                {canRecord ? (
                  <ResultForm
                    action={controls.record}
                    idPrefix={prefix}
                    placement={result?.placement ?? null}
                    notes={result?.notes ?? null}
                    athleteName={entry.studentName}
                  />
                ) : null}
                {result ? (
                  <ClearResultForm action={controls.clear} athleteName={entry.studentName} />
                ) : null}
              </div>
            </Disclosure>
          ) : null}
          <Disclosure
            icon={<Pencil aria-hidden />}
            label={
              <>
                Editar inscrição<span className="sr-only"> de {entry.studentName}</span>
              </>
            }
            className="basis-full"
          >
            <EntryForm action={controls.save} entry={entry} idPrefix={prefix} />
          </Disclosure>
          {result ? null : (
            <ConfirmTwice
              action={controls.remove}
              description={`Remover ${entry.studentName} deste evento? A inscrição sai da lista.`}
              confirmLabel="Remover"
              pendingLabel="Removendo…"
              destructiveTrigger
            >
              <Trash2 aria-hidden />
              Remover<span className="sr-only"> {entry.studentName} do evento</span>
            </ConfirmTwice>
          )}
        </div>
      ) : null}
    </li>
  );
}
