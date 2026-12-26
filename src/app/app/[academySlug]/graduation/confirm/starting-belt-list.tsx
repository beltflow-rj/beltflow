"use client";

import { CircleAlert, ListChecks } from "lucide-react";
import Link from "next/link";
import {
  type ReactNode,
  startTransition,
  useActionState,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { flushSync } from "react-dom";

import { ReadOnlyNotice, useAcademyReadOnly } from "@/components/app/academy-read-only";
import { SectionCard } from "@/components/app/section-card";
import { Field, FormMessage, focusReply, useFormError } from "@/components/forms/form-parts";
import { BeltInfo } from "@/components/students/belt-chip";
import { Button } from "@/components/ui/button";
import { BATCH_LIMIT_MS } from "@/lib/answer-limit";
import { studentPath } from "@/lib/classes/paths";
import { type ActionState, initialActionState, settledAction } from "@/lib/forms";
import { approverWarnings } from "@/lib/graduation/domain";
import { studentMetaLine } from "@/lib/graduation/list-view";
import type { BeltColor } from "@/lib/graduation/official-rules";
import { confirmBeltFromListPath } from "@/lib/graduation/paths";
import {
  blockedNote,
  type DateField,
  dateProblems,
  INCOMPLETE_DATE,
  isMarkable,
  markedRows,
  markedText,
  remainingText,
  type RowProblem,
  rowValues,
  serverProblems,
  type StartingBeltEdit,
  type StartingBeltEdits,
  startingBeltRows,
  type StartingBeltRow,
  type StartingBeltsResult,
} from "@/lib/graduation/starting-belts";
import { formatDateBR } from "@/lib/students/domain";
import { cn } from "@/lib/utils";

import { FinalStep } from "./final-step";

// Lista "Conferir faixas" (Sprint 10d). Nada vem marcado, não há "marcar todos" (D-10d-4) e o app não
// sugere data (D-10d-5): cada marca e cada data que falta é do mestre. São dois passos: "Confirmar
// marcados" confere as datas e abre a frase final; "Confirmar N faixas" grava, tudo ou nada.

/**
 * O que foi marcado e digitado e ainda não foi gravado, por vínculo: abrir a ficha de um aluno e
 * voltar não apaga o trabalho. Só na memória da aba; recarregar a página ou sair limpa.
 */
const drafts = new Map<string, StartingBeltEdits>();

const DATE_FIELDS: { field: DateField; label: string }[] = [
  { field: "beltSince", label: "Na faixa desde" },
  { field: "degreeSince", label: "Último grau em" },
];

/** Campos de data da linha: "Último grau em" só existe para quem tem grau. */
const dateFields = (row: StartingBeltRow) =>
  row.degree > 0 ? DATE_FIELDS : DATE_FIELDS.slice(0, 1);

/** Datas da linha que vieram da planilha. */
const sheetDateFields = (row: StartingBeltRow) =>
  DATE_FIELDS.filter(({ field }) => row[field] !== null);

const dateInputId = (row: StartingBeltRow, field: DateField) => `${field}-${row.studentId}`;

/** O navegador entrega vazia a data digitada pela metade; só o próprio campo sabe que falta parte. */
function isIncomplete(id: string): boolean {
  const input = document.getElementById(id);
  return input instanceof HTMLInputElement && input.validity.badInput;
}

type Props = {
  /** confirmStartingBeltsAction com (slug) no bind. */
  action: (
    prev: ActionState<StartingBeltsResult>,
    formData: FormData,
  ) => Promise<ActionState<StartingBeltsResult>>;
  slug: string;
  /** Vínculo de quem está vendo: o rascunho é dele, nesta academia. */
  membershipId: string;
  /** Os alunos desta página. */
  rows: StartingBeltRow[];
  /** Quantos faltam em todas as páginas. */
  total: number;
  /** A página do endereço (?pagina=): só muda quando a pessoa troca de página. */
  requested: number;
  /** A página mostrada: a pedida ou, se ela já ficou vazia, a última que existe. */
  page: number;
  pages: number;
  today: string;
  /** Faixa de quem aprova; nulo sem ficha de professor com faixa: a lista só mostra. */
  approver: { belt: BeltColor; degree: number | null } | null;
  /** No lugar da lista quando não falta ninguém. */
  empty: ReactNode;
};

export function StartingBeltList({
  action,
  slug,
  membershipId,
  rows,
  total,
  requested,
  page,
  pages,
  today,
  approver,
  empty,
}: Props) {
  const [state, formAction, isPending] = useActionState<ActionState<StartingBeltsResult>, FormData>(
    settledAction(action, [], { limitMs: BATCH_LIMIT_MS }),
    initialActionState,
  );
  const [edits, setEdits] = useState<StartingBeltEdits>(() => drafts.get(membershipId) ?? {});
  const [problems, setProblems] = useState<Record<string, RowProblem>>({});
  // As linhas do último "Confirmar marcados" sem problema: o passo final vale só para elas.
  const [reviewed, setReviewed] = useState<string | null>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const doneRef = useRef<HTMLDivElement>(null);
  const finalStepRef = useRef<HTMLFormElement>(null);
  const noneMarkedRef = useRef<HTMLParagraphElement>(null);
  const reviewRef = useRef<HTMLButtonElement>(null);
  // A resposta que já não vale para o que está na tela: a pessoa trocou de página ou conferiu de novo.
  const [dismissed, setDismissed] = useState<ActionState<StartingBeltsResult> | null>(null);
  const answer = state === dismissed ? initialActionState : state;

  const [seen, setSeen] = useState({ state, requested, page });
  if (seen.state !== state || seen.requested !== requested || seen.page !== page) {
    setSeen({ state, requested, page });
    setReviewed(null);
    if (seen.state !== state) {
      const { errors = {}, left = [] } = state.data ?? {};
      setProblems(serverProblems(errors));
      setEdits(Object.fromEntries(Object.entries(edits).filter(([id]) => !left.includes(id))));
    } else if (seen.requested !== requested) {
      // Só na troca pedida pela pessoa. Quando a página muda sozinha (a última ficou vazia e a lista
      // encolheu), a resposta é a que a pessoa está esperando.
      setDismissed(state);
    }
  }

  useEffect(() => {
    drafts.set(membershipId, edits);
  }, [membershipId, edits]);

  const firstProblem = () =>
    listRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]') ?? null;
  const { message: errorMessage } = useFormError(answer, firstProblem);
  useEffect(() => {
    if (state.status === "success") focusReply(doneRef.current);
  }, [state]);
  const message =
    answer.status === "success" ? (
      <div ref={doneRef} tabIndex={-1} className="rounded-lg">
        <FormMessage state={answer} />
      </div>
    ) : (
      errorMessage
    );
  // Nada a fazer com quem foi enviado: a resposta fica em cima da lista nova. Senão, junto do botão.
  const messageOnTop = total === 0 || answer.data?.finished === true;

  const readOnly = useAcademyReadOnly() !== null;
  const editable = !readOnly && approver !== null;
  // Só com alguém que possa ser marcado: numa página só de bloqueados, o botão não teria o que fazer.
  const withBoxes = editable && rows.some(isMarkable);
  const marked = editable ? markedRows(rows, edits) : [];
  const payload = JSON.stringify(startingBeltRows(marked));
  const confirming = reviewed === payload && marked.length > 0;
  const noneMarked = reviewed === payload && marked.length === 0;
  const warnings = approver
    ? [...new Set(marked.flatMap(({ row }) => approverWarnings(approver, row.belt)))]
    : [];

  function edit(row: StartingBeltRow, change: Partial<StartingBeltEdit>) {
    setReviewed(null);
    setEdits((all) => ({
      ...all,
      [row.studentId]: { ...rowValues(row, all[row.studentId]), ...change },
    }));
    setProblems((all) => {
      const rest = { ...all };
      delete rest[row.studentId];
      return rest;
    });
  }

  function review() {
    const found: Record<string, RowProblem> = {};
    for (const { row, values } of marked) {
      const problem = dateProblems(row, values, today);
      for (const { field } of dateFields(row))
        if (isIncomplete(dateInputId(row, field))) problem[field] = INCOMPLETE_DATE;
      if (Object.keys(problem).length > 0) found[row.studentId] = problem;
    }
    flushSync(() => {
      setDismissed(state);
      setProblems(found);
      setReviewed(Object.keys(found).length === 0 ? payload : null);
    });
    // Sem problema, o foco vai para a caixa do passo final, não para o botão que grava: o leitor de
    // tela lê a frase e o aviso, o celular mostra a caixa inteira e um Enter a mais não confirma.
    (firstProblem() ?? finalStepRef.current ?? noneMarkedRef.current)?.focus();
  }

  function submitFinal() {
    if (isPending) return;
    const formData = new FormData();
    formData.set("rows", payload);
    startTransition(() => formAction(formData));
  }

  return (
    <div className="grid min-w-0 gap-6">
      {messageOnTop ? message : null}

      {total === 0 ? (
        empty
      ) : (
        <SectionCard
          title={remainingText(total)}
          icon={<ListChecks aria-hidden />}
          contentClassName="grid gap-5"
        >
          {editable ? (
            <div className="text-muted-foreground grid max-w-[65ch] gap-1 text-sm text-pretty">
              <p>
                {withBoxes
                  ? "Marque quem está com a faixa certa. "
                  : "Ninguém nesta página pode ser marcado. Veja em cada aluno o motivo e o que fazer. "}
                Faixa errada? Toque no nome e corrija na ficha.
              </p>
              {withBoxes ? (
                <p>
                  {rows.some((row) => sheetDateFields(row).length > 0)
                    ? "As datas que já aparecem vieram da planilha: confira também. "
                    : null}
                  Sem o dia exato, use o primeiro dia do mês.
                </p>
              ) : null}
            </div>
          ) : null}

          <fieldset
            disabled={confirming || isPending}
            // Enquanto o mestre lê a frase final, as datas continuam legíveis.
            className="min-w-0 [&_input:disabled]:opacity-100"
          >
            <legend className="sr-only">Alunos com a faixa a confirmar</legend>
            <ul ref={listRef} className="divide-border/70 border-border/70 grid divide-y border-y">
              {rows.map((row) => (
                <StartingBeltItem
                  key={row.studentId}
                  row={row}
                  values={rowValues(row, edits[row.studentId])}
                  problem={problems[row.studentId]}
                  editable={editable}
                  withBoxes={withBoxes}
                  slug={slug}
                  page={page}
                  today={today}
                  onEdit={(change) => edit(row, change)}
                />
              ))}
            </ul>
          </fieldset>

          {messageOnTop ? null : message}

          {readOnly ? (
            <ReadOnlyNotice />
          ) : !withBoxes ? null : confirming ? (
            <FinalStep
              ref={finalStepRef}
              count={marked.length}
              warnings={warnings}
              isPending={isPending}
              onConfirm={submitFinal}
              onBack={() => {
                flushSync(() => setReviewed(null));
                reviewRef.current?.focus();
              }}
            />
          ) : (
            <div className="grid gap-3">
              {noneMarked ? (
                <p
                  ref={noneMarkedRef}
                  role="alert"
                  tabIndex={-1}
                  className="text-destructive flex w-fit items-center gap-2 rounded-sm text-sm"
                >
                  <CircleAlert className="size-4 shrink-0" aria-hidden />
                  Marque pelo menos um aluno.
                </p>
              ) : null}
              <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
                <Button ref={reviewRef} type="button" variant="action" onClick={review}>
                  Confirmar marcados
                </Button>
                <p className="text-muted-foreground text-sm tabular-nums">
                  {markedText(marked.length)}
                  {pages > 1 ? " nesta página" : null}
                </p>
              </div>
            </div>
          )}
        </SectionCard>
      )}
    </div>
  );
}

function StartingBeltItem({
  row,
  values,
  problem,
  editable,
  withBoxes,
  slug,
  page,
  today,
  onEdit,
}: {
  row: StartingBeltRow;
  values: StartingBeltEdit;
  problem: RowProblem | undefined;
  /** Falso na academia suspensa e para quem não tem ficha com faixa: a linha só mostra. */
  editable: boolean;
  /** Alguma linha da página tem caixa: as outras deixam o lugar dela vazio, para alinhar. */
  withBoxes: boolean;
  slug: string;
  page: number;
  today: string;
  onEdit: (change: Partial<StartingBeltEdit>) => void;
}) {
  const noteId = useId();
  const canMark = editable && isMarkable(row);
  const note = blockedNote(row) ?? problem?.note;
  const sheetDates = sheetDateFields(row);

  return (
    <li
      data-student-id={row.studentId}
      data-blocked-by={row.blockedBy ?? undefined}
      className={cn(
        "grid min-w-0 gap-x-2 py-4",
        withBoxes && "grid-cols-[2.75rem_minmax(0,1fr)]",
        "has-checked:bg-brand-soft/50",
      )}
    >
      {canMark ? (
        <label className="grid size-11 cursor-pointer place-items-center">
          <input
            type="checkbox"
            checked={values.marked}
            aria-invalid={problem?.note ? true : undefined}
            aria-describedby={problem?.note ? noteId : undefined}
            className="accent-primary size-5"
            onChange={(event) => onEdit({ marked: event.target.checked })}
          />
          <span className="sr-only">Marcar {row.fullName}</span>
        </label>
      ) : withBoxes ? (
        <span aria-hidden />
      ) : null}

      <div className="grid min-w-0 gap-x-6 gap-y-3 xl:grid-cols-[minmax(0,1fr)_minmax(0,12rem)_minmax(0,22rem)]">
        <div className="grid min-w-0 content-start">
          <h3 className="min-w-0 text-base leading-snug font-bold wrap-anywhere">
            <Link
              href={studentPath(slug, row.studentId)}
              className="hover:text-brand focus-visible:ring-ring/50 inline-flex min-h-11 items-center rounded-sm underline-offset-4 outline-none hover:underline focus-visible:ring-3"
            >
              {row.fullName}
            </Link>
          </h3>
          <p className="text-muted-foreground text-sm tabular-nums">
            {studentMetaLine(row.registrationNumber, row.birthDate, today)}
          </p>
        </div>

        <div className="min-w-0 xl:pt-2.5">
          <BeltInfo
            belt={row.belt}
            degree={row.degree}
            note={row.declared ? undefined : "Faixa não informada"}
          />
        </div>

        {canMark ? (
          <div className="grid items-start gap-x-4 gap-y-3 sm:grid-cols-2">
            {dateFields(row).map(({ field, label }) => (
              <Field
                key={field}
                id={dateInputId(row, field)}
                name={field}
                type="date"
                label={label}
                aria-label={`${label}, ${row.fullName}`}
                min={row.birthDate}
                max={today}
                required={field === "beltSince" && values.marked}
                autoComplete="off"
                value={values[field]}
                onChange={(event) => onEdit({ [field]: event.target.value })}
                hint={
                  field === "degreeSince" && values.degreeSince === ""
                    ? "Sem a data do último grau, o próximo grau conta desde a entrada na faixa."
                    : undefined
                }
                errors={problem?.[field] ? [problem[field]] : undefined}
              />
            ))}
          </div>
        ) : sheetDates.length > 0 ? (
          <ul className="grid content-start gap-1 text-sm xl:pt-2.5">
            {sheetDates.map(({ field, label }) => (
              <li key={field}>
                {label} {formatDateBR(row[field] ?? "")}
              </li>
            ))}
          </ul>
        ) : null}

        {note ? (
          <div id={noteId} className="grid text-sm xl:col-span-full">
            {note.texts.map((text) => (
              <p
                key={text}
                className={cn(
                  "max-w-[65ch] text-pretty",
                  // Em vermelho, quem acabou de ser recusado, mesmo que agora esteja bloqueado.
                  problem?.note ? "text-destructive" : "text-muted-foreground",
                )}
              >
                {text}
              </p>
            ))}
            {note.link && editable ? (
              <Link
                href={confirmBeltFromListPath(slug, row.studentId, page)}
                className="text-action-ink inline-flex min-h-11 w-fit items-center font-semibold underline-offset-4 hover:underline"
              >
                {note.link}
                <span className="sr-only">, {row.fullName}</span>
              </Link>
            ) : null}
          </div>
        ) : null}
      </div>
    </li>
  );
}
