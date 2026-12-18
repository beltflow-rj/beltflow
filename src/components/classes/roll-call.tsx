"use client";

import {
  Ban,
  CheckCheck,
  ChevronDown,
  CircleAlert,
  ClipboardCheck,
  LoaderCircle,
  RotateCcw,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ReactNode, type Ref, useEffect, useId, useReducer, useRef, useState } from "react";
import { flushSync, useFormStatus } from "react-dom";

import { RollCountsBar } from "@/components/classes/roll-counts";
import { RollDropInSearch } from "@/components/classes/roll-drop-in-search";
import { RollRowItem } from "@/components/classes/roll-row";
import {
  createRollSender,
  failureSummary,
  groupRows,
  hasAnyMark,
  initRollState,
  isNoop,
  retryEntries,
  type RollEntry,
  rollCounts,
  type RollGroupsInput,
  rollReducer,
  type RollRow,
  type RollSender,
  rollSync,
  someMainMarked,
  unmarkedMainIds,
  unsavedLeaveMessage,
} from "@/components/classes/roll-state";
import { FormMessage, SubmitButton } from "@/components/forms/form-parts";
import { TextareaField } from "@/components/forms/textarea-field";
import { Button } from "@/components/ui/button";
import { recordAttendanceAction } from "@/features/attendance/actions";
import type { AttendanceStatus, SessionStatus } from "@/lib/classes/domain";
import { formatStudentCount } from "@/lib/classes/format";
import type { DropInCandidate } from "@/lib/classes/results";
import type { RollStudent } from "@/lib/classes/roll";
import type { ActionState } from "@/lib/forms";
import { cn } from "@/lib/utils";
import { CLASS_LIMITS } from "@/lib/validations/classes";

/** Quanto tempo o "Salvo" fica na linha depois da última gravação. */
const SAVED_VISIBLE_MS = 2500;
/** Os resultados são anunciados juntos, no máximo um anúncio por segundo. */
const ANNOUNCE_DELAY_MS = 1000;

/** Ação de formulário que mora fora da chamada (RollWorkspace), para o resultado sobreviver à troca de status. */
export type SessionFormAction<T> = {
  state: ActionState<T>;
  action: (formData: FormData) => void;
  pending: boolean;
};

export type RollCallProps = {
  slug: string;
  sessionId: string;
  /** Status da aula no último retrato do banco (cancelada: lista simples, sem contagens). */
  status: SessionStatus;
  /** Registrar e corrigir marcações, incluir e remover avulso (canEditSession). */
  canEdit: boolean;
  /** "Fechar chamada" (editável e aberta). */
  canClose: boolean;
  /** "Cancelar aula" (editável, aberta e sem marcação quando a página carregou). */
  canCancel: boolean;
  main: RollStudent[];
  onLeave: RollStudent[];
  dropIns: RollStudent[];
  others: RollStudent[];
  /** Página da turma, para matricular alunos (quem pode); null esconde o link. */
  enrollHref: string | null;
  close: SessionFormAction<{ absences: number }>;
  cancel: SessionFormAction<undefined>;
  /** Aviso de quem pode mexer (prazo do professor, chamada fechada): vai depois da lista. */
  notice?: ReactNode;
};

/**
 * Clique que leva a outra página do app sem abrir aba nova (link do topo, menu, card): a chamada
 * vai ser desmontada. Outro site fica com o beforeunload do navegador.
 */
function leavesPage(event: MouseEvent): boolean {
  if (event.defaultPrevented || event.button !== 0) return false;
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return false;
  const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
  if (!(link instanceof HTMLAnchorElement)) return false;
  if ((link.target && link.target !== "_self") || link.hasAttribute("download")) return false;
  const url = new URL(link.href, window.location.href);
  if (url.origin !== window.location.origin) return false;
  return url.pathname !== window.location.pathname || url.search !== window.location.search;
}

/**
 * A chamada de uma aula, no celular, no tatame. Cada toque grava na hora (recordAttendanceAction)
 * com a tela otimista e sem recarregar a página. As regras de sequência e de falha estão em
 * roll-state.ts. Quando a página renderiza de novo (fechar ou cancelar a aula, outro aparelho,
 * revalidação), a chamada se reconstrói com o retrato novo do banco (rebase), sem perder a
 * gravação a caminho nem a falha à espera de "Tentar de novo". Monte com key={sessionId}.
 */
export function RollCall({
  slug,
  sessionId,
  status,
  canEdit,
  canClose,
  canCancel,
  main,
  onLeave,
  dropIns,
  others,
  enrollHref,
  close,
  cancel,
  notice,
}: RollCallProps) {
  const router = useRouter();
  const [state, dispatch] = useReducer(
    rollReducer,
    { main, onLeave, dropIns, others },
    initRollState,
  );
  // Retrato novo do banco (as listas chegam como objetos novos só quando o servidor renderiza).
  const [snapshot, setSnapshot] = useState<RollGroupsInput>({ main, onLeave, dropIns, others });
  if (
    snapshot.main !== main ||
    snapshot.onLeave !== onLeave ||
    snapshot.dropIns !== dropIns ||
    snapshot.others !== others
  ) {
    const groups = { main, onLeave, dropIns, others };
    setSnapshot(groups);
    dispatch({ type: "rebase", groups });
  }
  const requestSeq = useRef(0);
  const sender = useRef<RollSender | null>(null);
  const changed = useRef(false);

  // Fechando ou cancelando: nada de toque novo, que chegaria ao banco depois do fechamento.
  const locked = close.pending || cancel.pending;
  const cancelled = status === "cancelled";
  const counts = rollCounts(state);
  const sync = rollSync(state);
  const unmarked = unmarkedMainIds(state);
  const failures = failureSummary(state);

  // "Salvo" some um pouco depois da última gravação confirmada.
  const hasSaved = Object.values(state.rows).some((row) => row.sync === "saved");
  const { savedVersion } = state;
  useEffect(() => {
    if (!hasSaved) return;
    const timer = setTimeout(() => dispatch({ type: "settleSaved" }), SAVED_VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [hasSaved, savedVersion]);

  // Leitor de tela: um anúncio que junta os resultados, sem um aviso por toque.
  const hasUnannounced = state.unannounced.saved > 0 || state.unannounced.failed.length > 0;
  useEffect(() => {
    if (!hasUnannounced) return;
    const timer = setTimeout(() => dispatch({ type: "announce" }), ANNOUNCE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [hasUnannounced]);

  // Marcação a caminho ou que falhou: sair perderia o aviso (e a marcação, se falhar). Fechar a
  // aba ou recarregar: o navegador pede confirmação. Link do app (topo, menu, card): a chamada
  // pergunta antes de navegar.
  const unsaved = sync.pending + sync.failed;
  useEffect(() => {
    if (unsaved === 0) return;
    const message = unsavedLeaveMessage(unsaved);
    const warnUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      // Navegadores antigos só pedem confirmação com returnValue preenchido.
      event.returnValue = "";
    };
    const guardLinks = (event: MouseEvent) => {
      if (!leavesPage(event) || window.confirm(message)) return;
      event.preventDefault();
      event.stopPropagation();
    };
    window.addEventListener("beforeunload", warnUnload);
    // Captura na janela: roda antes do <Link> do Next, que navegaria sem perguntar.
    window.addEventListener("click", guardLinks, true);
    return () => {
      window.removeEventListener("beforeunload", warnUnload);
      window.removeEventListener("click", guardLinks, true);
    };
  }, [unsaved]);

  // As marcações não revalidam nada (a chamada guarda o próprio estado), então o Next mantém no
  // cache de voltar/avançar as páginas como estavam antes dos toques. Ao sair depois de marcar,
  // espera a fila esvaziar e só então chama refresh(): a página para onde a pessoa foi (Chamada,
  // início) já mostra as marcações que ainda estavam a caminho.
  useEffect(() => {
    const flag = changed;
    const queue = sender;
    return () => {
      if (!flag.current) return;
      void (queue.current?.idle() ?? Promise.resolve()).then(() => router.refresh());
    };
  }, [router]);

  function nextRequest(): number {
    requestSeq.current += 1;
    return requestSeq.current;
  }

  /** Põe na fila de envio (uma requisição por vez; o que chegar no meio sai junto na próxima). */
  function send(entries: readonly RollEntry[], request: number) {
    changed.current = true;
    sender.current ??= createRollSender(
      (batch) => recordAttendanceAction(slug, sessionId, batch),
      (batch, result) => dispatch({ type: "resolve", entries: batch, result }),
    );
    void sender.current.push(entries.map((entry) => ({ ...entry, request })));
  }

  function submit(entries: readonly RollEntry[]) {
    if (entries.length === 0) return;
    const request = nextRequest();
    dispatch({ type: "request", request, entries });
    send(entries, request);
  }

  function editableRow(studentId: string): RollRow | null {
    if (!canEdit || locked) return null;
    return state.rows[studentId] ?? null;
  }

  function handleMark(studentId: string, status: AttendanceStatus) {
    const row = editableRow(studentId);
    if (!row) return;
    if (isNoop(row, status)) {
      // Nunca desmarca por toque repetido. Depois de uma falha, ficar com o que o banco tem
      // encerra o aviso (a linha diz qual marcação não foi salva).
      if (row.sync === "failed") dispatch({ type: "dismissFailure", studentId });
      return;
    }
    submit([{ studentId, status }]);
  }

  function handleRemoveDropIn(studentId: string) {
    const row = editableRow(studentId);
    if (!row || row.group !== "dropIns") return;
    if (row.saved === null && row.shown === null && row.sync !== "pending") {
      // Inclusão que nunca chegou ao banco (ou que falhou): só sai da tela.
      dispatch({ type: "discardRow", studentId });
      return;
    }
    if (!isNoop(row, null)) submit([{ studentId, status: null }]);
  }

  function handleRetry(studentId: string) {
    const row = editableRow(studentId);
    if (!row?.failure) return;
    submit([{ studentId, status: row.failure.status }]);
  }

  function retryAll() {
    if (!canEdit || locked) return;
    submit(retryEntries(state));
  }

  function markAllPresent() {
    if (!canEdit || locked) return;
    submit(unmarkedMainIds(state).map((studentId) => ({ studentId, status: "present" as const })));
  }

  function addDropIn(student: DropInCandidate) {
    if (!canEdit || locked) return;
    if (state.rows[student.id]) {
      handleMark(student.id, "present");
      return;
    }
    const request = nextRequest();
    dispatch({ type: "addDropIn", request, student });
    send([{ studentId: student.id, status: "present" }], request);
  }

  const mainRows = groupRows(state, "main");
  const onLeaveRows = groupRows(state, "onLeave");
  const dropInRows = groupRows(state, "dropIns");
  const otherRows = groupRows(state, "others");
  const showCancel = canCancel && !hasAnyMark(state);
  const showFooter =
    canClose || showCancel || close.state.status !== "idle" || cancel.state.status !== "idle";
  const { announcement } = state;
  // No celular, com os botões de marcação, o título da lista fica só para leitor de tela: o
  // primeiro aluno e "Marcar todos presentes" aparecem sem rolar a página.
  const compactTitle = canEdit && mainRows.length > 0;

  const rowList = (rows: RollRow[]) =>
    rows.map((row) => (
      <RollRowItem
        key={row.studentId}
        row={row}
        editable={canEdit}
        disabled={locked}
        showNoMark={!cancelled}
        showFailureReason={!failures?.sharedMessage}
        onMark={handleMark}
        onRemoveDropIn={handleRemoveDropIn}
        onRetry={handleRetry}
      />
    ));

  return (
    <div className="grid min-w-0 gap-4 sm:gap-6">
      {/* Aula cancelada não aconteceu: sem contagens nem "Sem marcação", só a lista. */}
      {cancelled ? null : <RollCountsBar counts={counts} />}

      {failures ? (
        <div className="border-destructive/40 flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl border p-3">
          <p className="text-destructive flex min-w-0 flex-1 basis-60 items-start gap-1.5 text-sm">
            <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span className="wrap-anywhere">
              <span className="font-semibold">{failures.text}</span>
              {failures.sharedMessage ? ` ${failures.sharedMessage}` : null}
            </span>
          </p>
          {canEdit && failures.count > 1 ? (
            <Button
              type="button"
              variant="outline"
              className="h-11 px-4"
              disabled={locked}
              onClick={retryAll}
            >
              <RotateCcw aria-hidden />
              Tentar todas
            </Button>
          ) : null}
        </div>
      ) : null}

      <section aria-labelledby="roll-main-title" className="grid min-w-0 gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="roll-main-title" className={cn("text-xl", compactTitle && "max-sm:sr-only")}>
            Alunos da turma{cancelled ? ` (${mainRows.length})` : null}
          </h2>
          {canEdit && mainRows.length > 0 ? (
            // O lugar do botão fica reservado: quando todos têm marcação, entra um aviso da mesma
            // altura, e a lista não sobe no meio dos toques.
            unmarked.length > 0 ? (
              <Button
                type="button"
                className="h-12 w-full px-4 sm:w-auto"
                disabled={locked}
                onClick={markAllPresent}
              >
                <CheckCheck aria-hidden />
                {someMainMarked(state)
                  ? "Marcar restantes como presentes"
                  : "Marcar todos presentes"}
              </Button>
            ) : (
              <p className="text-muted-foreground flex h-12 items-center gap-2 text-sm font-semibold">
                <CheckCheck className="text-success size-5 shrink-0" aria-hidden />
                Todos da lista têm marcação.
              </p>
            )
          ) : null}
        </div>
        {mainRows.length === 0 ? (
          <div className="bg-card rounded-xl border p-6 text-center">
            <p className="font-semibold">Nenhum aluno matriculado nesta turma na data da aula.</p>
            {canEdit ? (
              <p className="text-muted-foreground mt-1 text-sm">
                Quem treinou sem matrícula entra como avulso, logo abaixo.
              </p>
            ) : null}
            {enrollHref ? (
              <Button asChild variant="outline" className="mt-4 h-11">
                <Link href={enrollHref}>Matricular alunos na turma</Link>
              </Button>
            ) : null}
          </div>
        ) : (
          <ul className="bg-card min-w-0 divide-y rounded-xl border">{rowList(mainRows)}</ul>
        )}
      </section>

      {onLeaveRows.length > 0 ? (
        <details className="group bg-card min-w-0 rounded-xl border">
          {/* Sem o marcador padrão (some com display flex em alguns navegadores): a seta mostra que abre. */}
          <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 font-semibold [&::-webkit-details-marker]:hidden">
            Em licença ({onLeaveRows.length})
            <ChevronDown
              className="text-muted-foreground ease-brand size-5 shrink-0 transition-transform duration-220 group-open:rotate-180"
              aria-hidden
            />
          </summary>
          <p className="text-muted-foreground border-t px-4 pt-3 text-sm">
            Aluno em licença não leva falta ao fechar a chamada.
          </p>
          <ul className="divide-y">{rowList(onLeaveRows)}</ul>
        </details>
      ) : null}

      {dropInRows.length > 0 || canEdit ? (
        <section aria-labelledby="roll-dropins-title" className="grid min-w-0 gap-3">
          <div>
            <h2 id="roll-dropins-title" className="text-xl">
              Avulsos
            </h2>
            <p className="text-muted-foreground mt-1 text-sm">
              Quem treinou sem matrícula na turma. Só entra como presente.
            </p>
          </div>
          {dropInRows.length > 0 ? (
            <ul className="bg-card min-w-0 divide-y rounded-xl border">{rowList(dropInRows)}</ul>
          ) : null}
          {canEdit ? (
            <RollDropInSearch
              slug={slug}
              sessionId={sessionId}
              exclude={new Set(Object.keys(state.rows))}
              disabled={locked}
              onAdd={addDropIn}
            />
          ) : null}
        </section>
      ) : null}

      {otherRows.length > 0 ? (
        <section aria-labelledby="roll-others-title" className="grid min-w-0 gap-3">
          <div>
            <h2 id="roll-others-title" className="text-xl">
              Saíram da lista ({otherRows.length})
            </h2>
            <p className="text-muted-foreground mt-1 text-sm">
              Foram marcados nesta aula e depois arquivados, inativados ou cancelados. A marcação
              continua valendo na frequência.
            </p>
          </div>
          <ul className="bg-card min-w-0 divide-y rounded-xl border">{rowList(otherRows)}</ul>
        </section>
      ) : null}

      {notice}

      {showFooter ? (
        <section aria-labelledby="roll-footer-title" className="grid gap-4 border-t pt-6">
          <h2 id="roll-footer-title" className="sr-only">
            Fechar ou cancelar a aula
          </h2>
          <ResultMessage state={close.state} />
          <ResultMessage state={cancel.state} />
          {canClose ? (
            <CloseRollControl
              action={close.action}
              disabled={locked}
              pendingSaves={sync.pending}
              failedSaves={sync.failed}
              unmarked={counts.unmarked}
              hasOnLeave={onLeaveRows.length > 0}
            />
          ) : null}
          {showCancel ? (
            <CancelSessionControl action={cancel.action} state={cancel.state} disabled={locked} />
          ) : null}
        </section>
      ) : null}

      <p role="status" className="sr-only">
        {announcement.text}
        {announcement.version % 2 === 1 ? "\u00a0" : null}
      </p>
    </div>
  );
}

/** Resultado de "Fechar chamada" ou "Cancelar aula"; no sucesso, recebe o foco (o botão sumiu). */
function ResultMessage({ state }: { state: ActionState<unknown> }) {
  const ref = useRef<HTMLDivElement>(null);
  const success = state.status === "success";
  useEffect(() => {
    if (success) ref.current?.focus();
  }, [success]);
  if (state.status === "idle") return null;
  return (
    <div ref={ref} tabIndex={-1} className="rounded-lg">
      <FormMessage state={state} />
    </div>
  );
}

/**
 * `disabled` só quando é para travar: o SubmitButton espalha as props depois de calcular o
 * próprio disabled (pendente), e um `disabled={false}` explícito destravaria o botão no envio.
 */
function blocked(isBlocked: boolean): { disabled?: true } {
  return isBlocked ? { disabled: true } : {};
}

/** "Voltar" de um passo de confirmação: parado enquanto o envio está no ar. */
function BackButton({
  onClick,
  buttonRef,
}: {
  onClick: () => void;
  buttonRef?: Ref<HTMLButtonElement>;
}) {
  const { pending } = useFormStatus();
  return (
    <Button
      ref={buttonRef}
      type="button"
      variant="ghost"
      className="h-11 px-4"
      disabled={pending}
      onClick={onClick}
    >
      Voltar
    </Button>
  );
}

function CloseRollControl({
  action,
  disabled,
  pendingSaves,
  failedSaves,
  unmarked,
  hasOnLeave,
}: {
  action: (formData: FormData) => void;
  disabled: boolean;
  pendingSaves: number;
  failedSaves: number;
  unmarked: number;
  hasOnLeave: boolean;
}) {
  const [confirming, setConfirming] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const backRef = useRef<HTMLButtonElement>(null);
  const descriptionId = useId();
  const waiting = pendingSaves > 0;

  function open() {
    flushSync(() => setConfirming(true));
    const confirm = confirmRef.current;
    (confirm && !confirm.disabled ? confirm : backRef.current)?.focus();
  }

  function back() {
    flushSync(() => setConfirming(false));
    triggerRef.current?.focus();
  }

  if (!confirming) {
    return (
      <Button
        ref={triggerRef}
        type="button"
        className="h-12 w-full px-4 sm:w-fit"
        disabled={disabled}
        onClick={open}
      >
        <ClipboardCheck aria-hidden />
        Fechar chamada
      </Button>
    );
  }

  return (
    <form action={action} className="bg-card grid gap-4 rounded-xl border p-4">
      <div id={descriptionId} className="grid gap-1 text-sm">
        <p className="font-semibold">Quem ficou sem marcação vai ficar com falta.</p>
        <p>
          {unmarked === 0
            ? "Todos os alunos da lista já têm marcação."
            : `Sem marcação agora: ${formatStudentCount(unmarked)}.`}
          {hasOnLeave ? " Quem está em licença não leva falta." : null}
        </p>
        {waiting ? (
          <p className="text-muted-foreground flex items-start gap-1.5">
            <LoaderCircle className="mt-0.5 size-4 shrink-0 animate-spin" aria-hidden />
            Salvando as últimas marcações. Já dá para fechar quando terminar.
          </p>
        ) : null}
        {failedSaves > 0 ? (
          <p className="text-destructive flex items-start gap-1.5">
            <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
            {failedSaves === 1
              ? "1 marcação não foi salva. Para mantê-la, toque em Tentar de novo na lista."
              : `${failedSaves} marcações não foram salvas. Para mantê-las, toque em Tentar todas, acima da lista.`}
          </p>
        ) : null}
      </div>
      <div className="flex flex-wrap gap-2">
        <SubmitButton
          ref={confirmRef}
          pendingLabel="Fechando…"
          aria-describedby={descriptionId}
          {...blocked(waiting || disabled)}
        >
          <ClipboardCheck aria-hidden />
          Confirmar e fechar
        </SubmitButton>
        <BackButton buttonRef={backRef} onClick={back} />
      </div>
    </form>
  );
}

function CancelSessionControl({
  action,
  state,
  disabled,
}: {
  action: (formData: FormData) => void;
  state: ActionState<undefined>;
  disabled: boolean;
}) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const reasonRef = useRef<HTMLTextAreaElement>(null);

  function show() {
    flushSync(() => setOpen(true));
    reasonRef.current?.focus();
  }

  function hide() {
    flushSync(() => setOpen(false));
    triggerRef.current?.focus();
  }

  if (!open) {
    return (
      <Button
        ref={triggerRef}
        type="button"
        variant="outline"
        className="h-11 w-fit px-4"
        disabled={disabled}
        onClick={show}
      >
        <Ban aria-hidden />
        Cancelar aula
      </Button>
    );
  }

  const failed = state.status === "error";
  return (
    <form action={action} noValidate className="bg-card grid gap-4 rounded-xl border p-4">
      <p className="text-sm">
        Para quando a aula não aconteceu (feriado, chuva forte). Aula cancelada não conta na
        frequência e não recebe chamada.
      </p>
      <TextareaField
        ref={reasonRef}
        id="cancel-reason"
        name="reason"
        label="Motivo do cancelamento"
        hint={`De ${CLASS_LIMITS.cancelReasonMin} a ${CLASS_LIMITS.cancelReasonMax} caracteres.`}
        rows={2}
        maxLength={CLASS_LIMITS.cancelReasonMax}
        required
        defaultValue={failed ? (state.values?.reason ?? "") : ""}
        errors={failed ? state.fieldErrors?.reason : undefined}
      />
      <div className="flex flex-wrap gap-2">
        <SubmitButton variant="destructive" pendingLabel="Cancelando…" {...blocked(disabled)}>
          <Ban aria-hidden />
          Confirmar cancelamento
        </SubmitButton>
        <BackButton onClick={hide} />
      </div>
    </form>
  );
}
