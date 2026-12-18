"use client";

import {
  Ban,
  CheckCheck,
  ChevronDown,
  CircleAlert,
  ClipboardCheck,
  Clock,
  LoaderCircle,
  RotateCcw,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  type ReactNode,
  type Ref,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { flushSync, useFormStatus } from "react-dom";

import { RollCountsBar } from "@/components/classes/roll-counts";
import { RollDropInSearch } from "@/components/classes/roll-drop-in-search";
import { rollControlId, RollRowItem } from "@/components/classes/roll-row";
import {
  closeListText,
  failedRows,
  failureSummary,
  groupRows,
  hasAnyMark,
  initRollState,
  leaveWarningCount,
  mainFailedCount,
  markAllDoneText,
  markTapAction,
  removeDropInAction,
  retryEntries,
  type RollEntry,
  type RollEvent,
  rollCounts,
  type RollGroupName,
  type RollGroupsInput,
  type RollRow,
  rollSync,
  someMainMarked,
  unmarkedMainIds,
  unsavedLeaveMessage,
} from "@/components/classes/roll-state";
import { rollStore } from "@/components/classes/roll-store";
import { FormMessage, SubmitButton } from "@/components/forms/form-parts";
import { TextareaField } from "@/components/forms/textarea-field";
import { Button } from "@/components/ui/button";
import { recordAttendanceAction } from "@/features/attendance/actions";
import { type AttendanceStatus, msUntil, type SessionStatus } from "@/lib/classes/domain";
import { sessionNotEndedText } from "@/lib/classes/format";
import { rollPath } from "@/lib/classes/paths";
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
  /** Usuário da página: a memória da chamada na aba é dele (roll-store.ts). */
  userId: string;
  /**
   * Turma, dia e horário da aula, para o aviso que aparece fora da chamada quando uma marcação
   * não é salva depois de a pessoa sair dela: "Treino livre, 18/12, 07:00–08:00".
   */
  title: string;
  /** Fim da aula (instante ISO) e a hora dele no fuso da academia ("20:30"): aviso no fechamento. */
  endsAt: string;
  endTime: string;
  /**
   * Instante do servidor (ms) em que as listas desta renderização foram lidas do banco. Uma linha
   * com gravação confirmada depois dele fica com o que ela sabe (o retrato é mais velho).
   */
  renderedAt: number;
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
 * vai ser desmontada. Devolve o endereço de destino; null quando o clique não sai da página.
 * Outro site fica com o beforeunload do navegador.
 */
function leavingTo(event: MouseEvent): URL | null {
  if (event.defaultPrevented || event.button !== 0) return null;
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return null;
  const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
  if (!(link instanceof HTMLAnchorElement)) return null;
  if ((link.target && link.target !== "_self") || link.hasAttribute("download")) return null;
  const url = new URL(link.href, window.location.href);
  if (url.origin !== window.location.origin) return null;
  return url.pathname !== window.location.pathname || url.search !== window.location.search
    ? url
    : null;
}

/** Título de cada grupo da chamada: recebe o foco quando uma linha some com o foco nela. */
const GROUP_TITLE_IDS: Record<RollGroupName, string> = {
  main: "roll-main-title",
  onLeave: "roll-onleave-title",
  dropIns: "roll-dropins-title",
  others: "roll-others-title",
};

/** Controle principal da linha, para onde o foco vai depois de "Tentar de novo" ou "Tentar todas". */
function rowControl(row: RollRow, status: AttendanceStatus | null): HTMLElement | null {
  if (row.group === "dropIns" || status === null) {
    return document.getElementById(rollControlId(row.studentId, "remove"));
  }
  return document.getElementById(rollControlId(row.studentId, status));
}

/**
 * A chamada de uma aula, no celular, no tatame. Cada toque grava na hora (recordAttendanceAction)
 * com a tela otimista e sem recarregar a página. As regras de sequência e de falha estão em
 * roll-state.ts. O estado e a fila de envio moram na memória da aba (roll-store.ts), não no
 * componente: sair da chamada de qualquer jeito (link, voltar do navegador, gesto de voltar) não
 * para as gravações, e o que falhar depois aparece no aviso do layout da academia. Ao voltar, a
 * chamada mostra de novo o que está a caminho e o que falhou. Quando a página renderiza de novo
 * (fechar ou cancelar a aula, outro aparelho, revalidação), a chamada se reconstrói com o retrato
 * novo do banco (rebase), sem perder a gravação a caminho nem a falha à espera de "Tentar de
 * novo". Monte com key={sessionId}.
 */
export function RollCall({
  slug,
  sessionId,
  userId,
  title,
  endsAt,
  endTime,
  renderedAt,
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
  // Retrato do banco desta renderização (as listas chegam como objetos novos só quando o
  // servidor renderiza a página).
  const groups = useMemo<RollGroupsInput>(
    () => ({ main, onLeave, dropIns, others }),
    [main, onLeave, dropIns, others],
  );
  const cancelled = status === "cancelled";
  // O que a tela mostra antes de a chamada entrar na memória da aba (servidor e hidratação).
  const [initial] = useState(() => initRollState(groups, { renderedAt, cancelled }));
  const state = useSyncExternalStore(
    rollStore.subscribe,
    () => rollStore.getState(sessionId) ?? initial,
    () => initial,
  );
  const dispatch = useCallback(
    (event: RollEvent) => rollStore.dispatch(sessionId, event),
    [sessionId],
  );
  const changed = useRef(false);

  // O que a abertura lê sem reabrir a chamada quando muda: reabrir a cada retrato novo
  // reconstruiria o estado à toa (o retrato novo entra pelo "rebase" abaixo).
  const opening = useRef({ groups, renderedAt, cancelled, title });
  useLayoutEffect(() => {
    opening.current = { groups, renderedAt, cancelled, title };
  });

  // A chamada entra na memória da aba ao montar, antes de qualquer toque, e sai ao desmontar. Numa
  // visita seguinte, o que ficou na aba (gravação a caminho, falha, gravação confirmada depois
  // deste retrato) se reconstrói sobre ele.
  useLayoutEffect(() => {
    const atOpen = opening.current;
    rollStore.open(sessionId, {
      label: { userId, slug, href: rollPath(slug, sessionId), title: atOpen.title },
      initial,
      groups: atOpen.groups,
      renderedAt: atOpen.renderedAt,
      cancelled: atOpen.cancelled,
      send: (entries) => recordAttendanceAction(slug, sessionId, entries),
    });
    return () => rollStore.close(sessionId);
  }, [userId, slug, sessionId, initial]);

  // Retrato novo do banco (fechar, cancelar, outro aparelho, revalidação): a chamada se reconstrói
  // com ele, antes de a tela ser pintada.
  const seenGroups = useRef(groups);
  useLayoutEffect(() => {
    if (seenGroups.current === groups) return;
    seenGroups.current = groups;
    dispatch({ type: "rebase", groups, renderedAt, cancelled });
  }, [groups, renderedAt, cancelled, dispatch]);

  // O controle usado saiu da tela ("Tentar de novo", "Tentar todas", "Marcar todos presentes"):
  // o foco vai para o lugar certo na mesma renderização, e não para o começo da página (quem usa
  // teclado ou leitor de tela continua no mesmo ponto da lista).
  const focusNext = useRef<(() => HTMLElement | null) | null>(null);
  useLayoutEffect(() => {
    const find = focusNext.current;
    if (!find) return;
    focusNext.current = null;
    const active = document.activeElement;
    if (active && active !== document.body) return;
    find()?.focus();
  });
  const markAllDoneRef = useRef<HTMLParagraphElement>(null);

  // Fechando ou cancelando: nada de toque novo, que chegaria ao banco depois do fechamento.
  const locked = close.pending || cancel.pending;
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
  }, [hasSaved, savedVersion, dispatch]);

  // Leitor de tela: um anúncio que junta os resultados, sem um aviso por toque.
  const hasUnannounced = state.unannounced.saved > 0 || state.unannounced.failed.length > 0;
  useEffect(() => {
    if (!hasUnannounced) return;
    const timer = setTimeout(() => dispatch({ type: "announce" }), ANNOUNCE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [hasUnannounced, dispatch]);

  // Marcação a caminho ou que falhou. Fechar a aba, recarregar ou "Sair" perderia a memória da
  // aba: o navegador pede confirmação. Link do app (topo, menu, card): a fila continua fora da
  // chamada, e na academia o aviso do layout mostra o que falhar (roll-store.ts); por isso a
  // chamada só pergunta antes de navegar quando há falha na tela, ou, para fora da academia, também
  // com gravação a caminho (leaveWarningCount). O voltar do navegador não passa por aqui.
  const { pending: pendingSaves, failed: failedSaves } = sync;
  useEffect(() => {
    if (pendingSaves + failedSaves === 0) return;
    const warnUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      // Navegadores antigos só pedem confirmação com returnValue preenchido.
      event.returnValue = "";
    };
    const guardLinks = (event: MouseEvent) => {
      const url = leavingTo(event);
      if (!url) return;
      const count = leaveWarningCount(url.pathname, slug, {
        pending: pendingSaves,
        failed: failedSaves,
      });
      if (count === 0 || window.confirm(unsavedLeaveMessage(count))) return;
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
  }, [pendingSaves, failedSaves, slug]);

  // As marcações não revalidam nada (a chamada guarda o próprio estado), então o Next mantém no
  // cache de voltar/avançar as páginas como estavam antes dos toques. Ao sair depois de marcar,
  // espera a fila esvaziar e só então chama refresh(): a página para onde a pessoa foi (Chamada,
  // início) já mostra as marcações que ainda estavam a caminho.
  useEffect(() => {
    const flag = changed;
    return () => {
      if (!flag.current) return;
      void rollStore.idle(sessionId).then(() => router.refresh());
    };
  }, [router, sessionId]);

  /** Põe na fila de envio (uma requisição por vez; o que chegar no meio sai junto na próxima). */
  function send(entries: readonly RollEntry[], request: number) {
    changed.current = true;
    rollStore.send(
      sessionId,
      entries.map((entry) => ({ ...entry, request })),
    );
  }

  function submit(entries: readonly RollEntry[]) {
    if (entries.length === 0) return;
    const request = rollStore.nextRequest();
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
    // Nunca desmarca por toque repetido. Depois de uma falha, ficar com a marcação que a tela
    // mostra encerra o aviso; se a mudança que falhou pode ter sido gravada (sem resposta do
    // banco), a marcação mostrada vai de novo ao banco, para ele ficar igual à tela.
    switch (markTapAction(row, status)) {
      case "send":
        submit([{ studentId, status }]);
        return;
      case "dismiss":
        dispatch({ type: "dismissFailure", studentId });
        return;
      case "none":
        return;
    }
  }

  function handleRemoveDropIn(studentId: string) {
    const row = editableRow(studentId);
    if (!row) return;
    switch (removeDropInAction(row)) {
      case "send":
        submit([{ studentId, status: null }]);
        return;
      case "discard":
        // Inclusão que o banco recusou: só sai da tela.
        dispatch({ type: "discardRow", studentId });
        return;
      case "none":
        return;
    }
  }

  function handleRetry(studentId: string) {
    const row = editableRow(studentId);
    if (!row?.failure) return;
    const status = row.failure.status;
    focusNext.current = () => rowControl(row, status);
    submit([{ studentId, status }]);
  }

  function retryAll() {
    if (!canEdit || locked) return;
    const [first] = failedRows(state);
    if (!first) return;
    const status = first.failure?.status ?? null;
    focusNext.current = () => rowControl(first, status);
    submit(retryEntries(state));
  }

  function markAllPresent() {
    if (!canEdit || locked) return;
    const ids = unmarkedMainIds(state);
    if (ids.length === 0) return;
    focusNext.current = () => markAllDoneRef.current;
    submit(ids.map((studentId) => ({ studentId, status: "present" as const })));
  }

  /** A linha saiu da tela com o foco nela (avulso removido, aluno que mudou de grupo). */
  function handleRowFocusLost(group: RollGroupName) {
    document.getElementById(GROUP_TITLE_IDS[group])?.focus();
  }

  function addDropIn(student: DropInCandidate) {
    if (!canEdit || locked) return;
    if (state.rows[student.id]) {
      handleMark(student.id, "present");
      return;
    }
    const request = rollStore.nextRequest();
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
        onFocusLost={handleRowFocusLost}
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
          <h2
            id="roll-main-title"
            tabIndex={-1}
            className={cn("text-xl", compactTitle && "max-sm:sr-only")}
          >
            Alunos da turma{cancelled ? ` (${mainRows.length})` : null}
          </h2>
          {canEdit && mainRows.length > 0 ? (
            // O lugar do botão fica reservado: quando não sobra ninguém sem marcação, entra um
            // aviso da mesma altura, e a lista não sobe no meio dos toques.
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
              <MarkAllDone ref={markAllDoneRef} failed={mainFailedCount(state)} />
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
          <summary
            id="roll-onleave-title"
            className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 font-semibold [&::-webkit-details-marker]:hidden"
          >
            Afastados ({onLeaveRows.length})
            <ChevronDown
              className="text-muted-foreground ease-brand size-5 shrink-0 transition-transform duration-220 group-open:rotate-180"
              aria-hidden
            />
          </summary>
          <p className="text-muted-foreground border-t px-4 pt-3 text-sm">
            Aluno afastado não leva falta ao fechar a chamada.
          </p>
          <ul className="divide-y">{rowList(onLeaveRows)}</ul>
        </details>
      ) : null}

      {dropInRows.length > 0 || canEdit ? (
        <section aria-labelledby="roll-dropins-title" className="grid min-w-0 gap-3">
          <div>
            <h2 id="roll-dropins-title" tabIndex={-1} className="text-xl">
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
            <h2 id="roll-others-title" tabIndex={-1} className="text-xl">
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
              listSize={mainRows.length}
              unmarked={counts.unmarked}
              hasOnLeave={onLeaveRows.length > 0}
              endsAt={endsAt}
              endTime={endTime}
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

/**
 * No lugar de "Marcar todos presentes" quando não sobra ninguém sem marcação. Recebe o foco
 * depois do toque no botão (tabIndex -1), que sai da tela. Com marcação que não foi salva, diz
 * quantas faltam, com o ícone de alerta.
 */
function MarkAllDone({ ref, failed }: { ref: Ref<HTMLParagraphElement>; failed: number }) {
  const Icon = failed > 0 ? CircleAlert : CheckCheck;
  return (
    <p
      ref={ref}
      tabIndex={-1}
      className="text-muted-foreground flex h-12 items-center gap-2 rounded-lg text-sm font-semibold"
    >
      <Icon
        className={cn("size-5 shrink-0", failed > 0 ? "text-destructive" : "text-success")}
        aria-hidden
      />
      {markAllDoneText(failed)}
    </p>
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
  listSize,
  unmarked,
  hasOnLeave,
  endsAt,
  endTime,
}: {
  action: (formData: FormData) => void;
  disabled: boolean;
  pendingSaves: number;
  failedSaves: number;
  /** Alunos da lista principal (0: ninguém leva falta). */
  listSize: number;
  unmarked: number;
  hasOnLeave: boolean;
  /** Fim da aula (instante ISO) e a hora dele no fuso da academia. */
  endsAt: string;
  endTime: string;
}) {
  const [confirming, setConfirming] = useState(false);
  // A aula ainda não tinha terminado quando a pessoa tocou em "Fechar chamada" (só aviso).
  const [early, setEarly] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const backRef = useRef<HTMLButtonElement>(null);
  const descriptionId = useId();
  const waiting = pendingSaves > 0;

  function open() {
    const beforeEnd = msUntil(endsAt) > 0;
    flushSync(() => {
      setEarly(beforeEnd);
      setConfirming(true);
    });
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
          {closeListText(listSize, unmarked)}
          {hasOnLeave ? " Quem está afastado não leva falta." : null}
        </p>
        {early ? (
          <p className="flex items-start gap-1.5">
            <Clock className="text-muted-foreground mt-0.5 size-4 shrink-0" aria-hidden />
            {sessionNotEndedText(endTime)}
          </p>
        ) : null}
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
          disabled={waiting || disabled}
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
        <SubmitButton variant="destructive" pendingLabel="Cancelando…" disabled={disabled}>
          <Ban aria-hidden />
          Confirmar cancelamento
        </SubmitButton>
        <BackButton onClick={hide} />
      </div>
    </form>
  );
}
