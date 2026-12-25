"use client";

import { CircleAlert, Info, ListChecks, Search } from "lucide-react";
import {
  startTransition,
  useActionState,
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import { ReadOnlyNotice, useAcademyReadOnly } from "@/components/app/academy-read-only";
import { useOpenedBy } from "@/components/app/opened-by";
import { browserStorage } from "@/components/classes/roll-tab";
import { Field, FormFields, FormMessage, focusReply } from "@/components/forms/form-parts";
import { SelectField } from "@/components/forms/select-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { BATCH_LIMIT_MS } from "@/lib/answer-limit";
import { type DraftOwner, loadDraft, saveDraft } from "@/lib/finance/batch-draft";
import {
  alreadyText,
  BATCH_MAX,
  BATCH_MESSAGES,
  BATCH_RESTORED,
  BATCH_UNANSWERED_CLOSED,
  BATCH_WAITING,
  batchQuestion,
  type BatchPayment,
  type BatchResult,
  batchUnansweredMessage,
  type DayPayment,
  dayPayments,
  guardiansText,
  invoiceLine,
  isOldDate,
  type LostBatch,
  markedCountText,
  type PendingInvoice,
  pendingMatcher,
  STAYS_MARKED,
  totalCents,
} from "@/lib/finance/batch-payments";
import { PAYMENT_METHOD_LABELS, type PaymentMethod } from "@/lib/finance/domain";
import { FINANCE_MESSAGES } from "@/lib/finance/form-data";
import { formatBRL } from "@/lib/finance/money";
import { type ActionState, settleFormAction } from "@/lib/forms";
import { PAYMENT_METHODS } from "@/lib/validations/finance";

import { FinanceSheet } from "../invoices/finance-sheet";
import { useRequestId } from "../use-request-id";
import { BatchOutcome } from "./batch-outcome";
import { ConfirmBatch } from "./confirm-batch";
import { MoneyText } from "./money-text";
import { PendingRow } from "./pending-row";

type Props = {
  slug: string;
  academyId: string;
  /** Todas as que faltam receber, por nome e da mais antiga para a mais nova. */
  invoices: PendingInvoice[];
  /** Hoje no fuso da academia: o último dia que a data aceita. */
  today: string;
  /** recordPaymentBatchAction com o slug no bind. */
  record: (userId: string, batch: BatchPayment) => Promise<ActionState<BatchResult>>;
  /** resumePaymentBatchAction com o slug no bind. */
  lookUp: (lost: LostBatch) => Promise<ActionState<PendingInvoice[]>>;
};

type Sending = {
  batch: BatchPayment;
  sent: PendingInvoice[];
  /** Repete um envio que ficou sem resposta. */
  repeats?: true;
};

const noChange = () => () => {};

/** A resposta com o que foi enviado: quem entrou sai da lista, e o resultado ainda precisa do nome. */
type Answer = ActionState<BatchResult> & {
  sent: PendingInvoice[];
  /** O envio que ficou sem resposta e pode ter entrado: até o servidor dizer, só ele sai de novo. */
  waiting: Sending | null;
};

/**
 * "Registrar vários pagamentos" (Sprint 17b): marca quem pagou num dia, confere a frase final com o extrato e
 * grava. A busca roda aqui, na lista que já veio, e não desmarca ninguém. O número do envio nasce quando a folha
 * abre e só troca quando o servidor disse o que houve com cada uma (useRequestId): sem resposta, tentar de novo não
 * repete o que já entrou, e a lista fica como estava, para a que entrou voltar do banco como registrada. Até lá, marcas,
 * data e forma ficam paradas: desmarcar quem já entrou esconderia o pagamento dele do resultado.
 *
 * Tudo isso fica também na aba (batch-draft.ts): sair, recarregar ou abrir uma ficha não perde as marcas. O envio é
 * guardado antes de sair: se a página recarrega sem a resposta, ele volta travado, com o mesmo número.
 */
export function BatchPayments({ slug, academyId, invoices, today, record, lookUp }: Props) {
  const readOnly = useAcademyReadOnly() !== null;
  const openedBy = useOpenedBy();
  /** De quem são as marcas guardadas na aba: de quem a abriu, e não da sessão que trouxe a página. */
  const owner = useMemo<DraftOwner>(() => ({ userId: openedBy, academyId }), [openedBy, academyId]);
  const [answer, send, pending] = useActionState<Answer, Sending>(
    async (_, sending) => {
      const state = await settleFormAction(() => record(openedBy, sending.batch), undefined, {
        limitMs: BATCH_LIMIT_MS,
      });
      // A recusa sem `data` (sessão, permissão) não fala do envio de antes. A da data fala: ele também foi recusado.
      const told = state.data || state.fieldErrors;
      const lost = state.unanswered || (sending.repeats && !told);
      const waiting = lost ? { ...sending, repeats: true as const } : null;
      return { ...state, sent: sending.sent, waiting };
    },
    { status: "idle", sent: [], waiting: null },
  );
  const { requestId, renew, adopt } = useRequestId(answer);
  const [query, setQuery] = useState("");
  const [paidOn, setPaidOn] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("pix");
  const [marks, setMarks] = useState<ReadonlySet<string>>(new Set());
  const [open, setOpen] = useState(false);
  const [dateError, setDateError] = useState<string | null>(null);
  const [noneMarked, setNoneMarked] = useState(false);
  /** Marcas de antes voltaram com a tela: o aviso fica até o primeiro envio. */
  const [restored, setRestored] = useState(false);
  /** O envio sem resposta que a aba guardou, até o servidor dizer de quem ele é. */
  const [lost, setLost] = useState<(LostBatch & Pick<BatchPayment, "paidOn" | "method">) | null>(
    null,
  );
  const [found, setFound] = useState<Sending | null>(null);
  const [lookUpError, setLookUpError] = useState<string | null>(null);
  const [looking, setLooking] = useState(false);
  const waiting = answer.status === "idle" ? found : answer.waiting;
  const stopped = waiting !== null || lost !== null;
  /** As que entraram e ainda estão na lista de antes: a recusa geral não traz a nova. */
  const [recorded, setRecorded] = useState<{ from: PendingInvoice[]; ids: ReadonlySet<string> }>({
    from: invoices,
    ids: new Set(),
  });
  const dateRef = useRef<HTMLInputElement>(null);
  const replyRef = useRef<HTMLDivElement>(null);
  const reviewRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLElement>(null);
  const searchBarRef = useRef<HTMLDivElement>(null);

  const [seen, setSeen] = useState(answer);
  if (seen !== answer) {
    setSeen(answer);
    const { data } = answer;
    setRestored(false);
    if (data) {
      const entered = data.recorded.map((r) => r.invoiceId);
      const gone = new Set([
        ...entered,
        ...data.left.filter((l) => !STAYS_MARKED.has(l.reason)).map((l) => l.invoiceId),
      ]);
      const stay = answer.sent.map((i) => i.id).filter((id) => !gone.has(id));
      setMarks(new Set(stay));
      // Tudo resolvido: o próximo extrato é de outro dia.
      if (stay.length === 0) setPaidOn("");
      setRecorded({
        from: invoices,
        ids: new Set([...(recorded.from === invoices ? recorded.ids : []), ...entered]),
      });
    }
    setDateError(answer.fieldErrors?.paidOn?.[0] ?? null);
    // Sem resposta, a folha continua aberta: é nela que se tenta de novo.
    if (!answer.unanswered) setOpen(false);
  }

  // O que a aba guardou só existe no navegador: a tela do servidor nasce sem marcas, e elas entram logo depois.
  const inBrowser = useSyncExternalStore(
    noChange,
    () => true,
    () => false,
  );
  const [loaded, setLoaded] = useState(false);
  if (inBrowser && !loaded && !readOnly) {
    setLoaded(true);
    const draft = loadDraft(browserStorage(), owner);
    if (draft) {
      const { paidOn, method, requestId } = draft;
      // A que foi paga, cancelada ou mudou de valor sai das marcas. No envio sem resposta, quem diz é o servidor.
      const kept = requestId
        ? draft.marks
        : draft.marks.filter((m) => invoices.some((i) => i.id === m.id && i.version === m.version));
      if (kept.length > 0 || draft.marks.length === 0) {
        setMarks(new Set(kept.map((m) => m.id)));
        setPaidOn(paidOn);
        setMethod(method);
        setRestored(kept.length > 0 && !requestId);
      }
      if (requestId) {
        setLooking(true);
        setLost({
          ...{ paidOn, method, requestId },
          items: kept.map((m) => ({ invoiceId: m.id, version: m.version })),
        });
      }
    }
  }

  const list = useMemo(() => {
    const now =
      recorded.from === invoices && recorded.ids.size > 0
        ? invoices.filter((i) => !recorded.ids.has(i.id))
        : invoices;
    // A que ficou em dúvida e saiu da lista nova pode ter entrado agora há pouco: fica, no alto, até o próximo envio.
    const doubt = answer.data?.left.filter((l) => l.reason === "unconfirmed") ?? [];
    const kept = answer.sent.filter(
      ({ id }) => doubt.some((l) => l.invoiceId === id) && !now.some((i) => i.id === id),
    );
    return kept.length > 0 ? [...kept, ...now] : now;
  }, [invoices, recorded, answer]);
  const search = useMemo(() => pendingMatcher(list), [list]);
  const shown = useMemo(() => search(query), [search, query]);
  const marked = useMemo(
    () => (waiting ? waiting.sent : list.filter((i) => marks.has(i.id))),
    [waiting, list, marks],
  );
  /** Os pagamentos do mesmo dia que só a última resposta contou, por aluno. */
  const told = useMemo(() => {
    const students = new Map(answer.sent.map((i) => [i.id, i.studentId]));
    return new Map<string, DayPayment[]>(
      answer.data?.left.flatMap((l) =>
        l.payments ? [[students.get(l.invoiceId)!, l.payments]] : [],
      ),
    );
  }, [answer]);
  /** O envio destas marcas, com os pagamentos do dia que a tela avisou que elas já têm. */
  const sending = (
    sent: PendingInvoice[],
    batch: Pick<BatchPayment, "paidOn" | "method" | "requestId">,
    repeats?: true,
  ): Sending => ({
    batch: {
      ...batch,
      items: sent.map((i) => ({
        invoiceId: i.id,
        amountCents: i.balanceCents,
        ...(i.stale ? { stale: true } : {}),
      })),
      shown: [...new Set(sent.flatMap((i) => dayPayments(i, batch.paidOn, told).map((p) => p.id)))],
    },
    sent,
    repeats,
  });
  const already = (invoice: PendingInvoice) => alreadyText(dayPayments(invoice, paidOn, told));
  /** As do envio que já entraram e saíram da lista não estão escondidas pela busca. */
  const hidden = list.filter((i) => marks.has(i.id) && !shown.includes(i)).length;
  const full = marked.length >= BATCH_MAX;

  const toggle = useCallback((id: string, on: boolean) => {
    setNoneMarked(false);
    setMarks((all) => {
      const next = new Set(all);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  }, []);

  const { requestId: lostId = null } = waiting?.batch ?? {};
  useEffect(() => {
    // Com o envio no ar, vale o que submit() guardou.
    if (!loaded || pending || lost) return;
    const kept = marked.map(({ id, version }) => ({ id, version }));
    saveDraft(browserStorage(), owner, { paidOn, method, marks: kept, requestId: lostId });
  }, [loaded, pending, lost, marked, owner, paidOn, method, lostId]);

  /** Lê o envio que a aba guardou. Quem chama já ligou `looking`. */
  const findLost = (asked: NonNullable<typeof lost>) => {
    const { requestId, items } = asked;
    void settleFormAction(() => lookUp({ requestId, items }), undefined, { saves: false }).then(
      (state) => showLost(asked, state),
    );
  };
  function showLost(
    { paidOn, method, requestId }: NonNullable<typeof lost>,
    state: ActionState<PendingInvoice[]>,
  ) {
    const sent = state.data;
    setLooking(false);
    setLookUpError(sent ? null : (state.message ?? null));
    if (!sent) return;
    setLost(null);
    setMarks(new Set(sent.map((i) => i.id)));
    if (sent.length === 0) return setPaidOn("");
    adopt(requestId);
    setFound(sending(sent, { paidOn, method, requestId }, true));
  }
  const findOnce = useEffectEvent(findLost);
  useEffect(() => {
    if (lost) findOnce(lost);
  }, [lost]);

  // A resposta recebe o foco. A folha que ela fechou acaba de devolvê-lo ao "Conferir": foi a tela que o levou, e não a
  // pessoa que foi para outro lugar.
  const wasOpen = useRef(false);
  const handled = useRef(answer);
  useEffect(() => {
    const closedNow = wasOpen.current && !open;
    wasOpen.current = open;
    if (handled.current === answer) return;
    handled.current = answer;
    if (closedNow && document.activeElement === reviewRef.current) reviewRef.current?.blur();
    focusReply(answer.fieldErrors?.paidOn ? dateRef.current : replyRef.current);
  }, [answer, open]);

  // Com a lista rolada, os primeiros achados nasciam atrás da busca, que está presa no alto. Sem mexer no foco.
  const searched = useRef(query);
  useEffect(() => {
    if (searched.current === query) return;
    searched.current = query;
    const [section, bar] = [listRef.current, searchBarRef.current];
    if (!section || !bar) return;
    const toStart = () => {
      // Solta, a busca está no começo da lista, a menos de uma borda dele.
      if (bar.getBoundingClientRect().top - section.getBoundingClientRect().top > 2)
        section.scrollIntoView({ block: "start" });
    };
    toStart();
    // No Safari, a rolagem que ainda terminava desfaz a primeira.
    const frame = requestAnimationFrame(toStart);
    return () => cancelAnimationFrame(frame);
  }, [query]);

  function review() {
    if (lost) {
      setLooking(true);
      return findLost(lost);
    }
    const date = !paidOn
      ? BATCH_MESSAGES.dateRequired
      : paidOn > today
        ? FINANCE_MESSAGES.paidOnFuture
        : null;
    setDateError(date);
    setNoneMarked(marked.length === 0);
    if (date) return dateRef.current?.focus();
    if (marked.length === 0) return;
    renew();
    setOpen(true);
  }

  function submit() {
    if (pending) return;
    // Antes de sair: se a página recarregar sem a resposta, o envio volta com o mesmo número.
    saveDraft(browserStorage(), owner, {
      ...{ paidOn, method, requestId },
      marks: marked.map(({ id, version }) => ({ id, version })),
    });
    startTransition(() => send(waiting ?? sending(marked, { paidOn, method, requestId })));
  }

  /**
   * A folha fechou: o navegador devolve o foco ao botão que a abriu, menos o Safari, que não foca botão no toque. Nele o
   * foco se perde ou ainda está na folha. Quem já está em outro lugar fica lá.
   */
  function closed() {
    setOpen(false);
    const active = document.activeElement;
    if (!active || active === document.body || active.closest("dialog")) reviewRef.current?.focus();
  }

  const { data } = answer;
  const showsResult = data && (data.recorded.length > 0 || data.left.length > 0);
  const unanswered = answer.status === "idle" ? stopped : Boolean(answer.unanswered);
  const reply =
    !unanswered && (answer.status === "idle" || answer.fieldErrors) ? null : (
      <div ref={replyRef} tabIndex={-1} className="grid gap-4 rounded-2xl">
        {unanswered || answer.message ? (
          // Cita o botão que está à vista: o da folha ou, com ela fechada, "Conferir".
          <FormMessage
            state={
              unanswered
                ? {
                    status: "error",
                    message:
                      lookUpError ??
                      (open ? batchUnansweredMessage(marked.length) : BATCH_UNANSWERED_CLOSED),
                  }
                : answer
            }
            focus={false}
          />
        ) : null}
        {showsResult ? (
          <div role="status" className="bg-card shadow-card rounded-2xl border p-4 sm:p-5">
            <BatchOutcome
              slug={slug}
              result={data}
              invoices={new Map(answer.sent.map((i) => [i.id, i]))}
            />
          </div>
        ) : null}
      </div>
    );

  if (list.length === 0 && !stopped) {
    return (
      <div className="grid min-w-0 gap-6">
        {reply}
        <p className="bg-card shadow-card rounded-(--radius-card) border px-6 py-10 text-center font-bold">
          Nenhuma mensalidade a receber.
        </p>
      </div>
    );
  }

  const rows = (
    <>
      {shown.length === 0 ? (
        <p className="text-muted-foreground px-4 py-8 text-center text-sm sm:px-6">
          Nenhuma mensalidade a receber{query ? " com essa busca" : ""}.
        </p>
      ) : (
        <ul className="grid min-w-0 divide-y">
          {shown.map((invoice) => (
            <PendingRow
              key={invoice.id}
              slug={slug}
              invoice={invoice}
              today={today}
              already={already(invoice)}
              box={!readOnly}
              marked={marks.has(invoice.id)}
              blocked={full && !marks.has(invoice.id)}
              onToggle={toggle}
            />
          ))}
        </ul>
      )}
    </>
  );

  return (
    <div className="grid min-w-0 gap-6">
      {open && unanswered ? null : reply}
      {restored && marked.length > 0 ? (
        <p role="status" className="bg-info-soft flex items-start gap-2 rounded-2xl p-4 text-sm">
          <Info className="text-info mt-0.5 size-4 shrink-0" aria-hidden />
          {BATCH_RESTORED}
        </p>
      ) : null}
      {readOnly ? (
        <ReadOnlyNotice />
      ) : (
        <FormFields
          locked={pending || stopped}
          legend="Data e forma do pagamento"
          className="max-w-xl sm:grid-cols-2"
        >
          <Field
            ref={dateRef}
            name="paidOn"
            type="date"
            label="Data do pagamento"
            required
            max={today}
            value={paidOn}
            onChange={(event) => {
              setPaidOn(event.target.value);
              setDateError(null);
            }}
            hint="Vale para todas as marcadas."
            errors={dateError ? [dateError] : undefined}
          />
          <SelectField
            name="method"
            label="Forma de pagamento"
            required
            value={method}
            onChange={(event) => setMethod(event.target.value as PaymentMethod)}
          >
            {PAYMENT_METHODS.map((m) => (
              <option key={m} value={m}>
                {PAYMENT_METHOD_LABELS[m]}
              </option>
            ))}
          </SelectField>
        </FormFields>
      )}

      {/* Sem overflow-hidden: ele soltaria a busca e a barra, que ficam presas na tela. */}
      <section
        ref={listRef}
        aria-label="Mensalidades a receber"
        className="bg-card shadow-card min-w-0 scroll-mt-16 rounded-(--radius-card) border lg:scroll-mt-0"
      >
        <div
          ref={searchBarRef}
          className="bg-card sticky top-16 z-10 rounded-t-(--radius-card) border-b px-4 py-2 sm:px-6 sm:py-3 lg:top-0"
        >
          <label htmlFor="batch-search" className="sr-only">
            Buscar pelo aluno, pelo responsável ou pela matrícula
          </label>
          <div className="relative">
            <Search
              aria-hidden
              className="text-muted-foreground pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2"
            />
            {/* Sem `name` e fora de um formulário: o nome buscado não vai ao endereço nem ao servidor. */}
            <Input
              id="batch-search"
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Aluno ou responsável"
              autoComplete="off"
              className="bg-background rounded-full pl-10"
            />
          </div>
        </div>

        {readOnly ? (
          rows
        ) : (
          <fieldset disabled={pending || stopped} className="min-w-0">
            <legend className="sr-only">Quem pagou neste dia</legend>
            {rows}
          </fieldset>
        )}

        {readOnly ? null : (
          <div className="bg-card sticky bottom-0 z-10 grid gap-1 rounded-b-(--radius-card) border-t px-4 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:px-6 sm:py-3">
            {noneMarked ? (
              <p role="alert" className="text-destructive flex items-center gap-2 text-sm">
                <CircleAlert className="size-4 shrink-0" aria-hidden />
                {BATCH_MESSAGES.noneMarked}
              </p>
            ) : null}
            {stopped && !pending ? <p className="text-sm text-pretty">{BATCH_WAITING}</p> : null}
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0 text-sm leading-snug tabular-nums">
                <div aria-live="polite" className="text-pretty">
                  {full ? <p>{BATCH_MESSAGES.limitReached}</p> : null}
                  {lost || (full && hidden === 0) ? null : (
                    <p>{markedCountText(marked.length, hidden)}</p>
                  )}
                </div>
                {lost ? null : (
                  <p className="font-bold">
                    <span className="sr-only">Total: </span>
                    {formatBRL(totalCents(marked))}
                  </p>
                )}
              </div>
              <Button
                ref={reviewRef}
                type="button"
                variant="action"
                className="shrink-0"
                disabled={pending || looking}
                onClick={review}
              >
                Conferir
                <ListChecks aria-hidden />
              </Button>
            </div>
          </div>
        )}
      </section>

      <FinanceSheet
        open={open}
        locked={pending}
        onClose={closed}
        title={open ? <MoneyText>{batchQuestion(marked, method, paidOn)}</MoneyText> : null}
      >
        {unanswered ? reply : null}
        <ConfirmBatch
          lines={(open ? marked : []).map((i) => ({
            id: i.id,
            text: invoiceLine(i),
            guardians: guardiansText(i.guardians),
            already: already(i),
          }))}
          oldDate={isOldDate(paidOn, today)}
          pending={pending}
          onConfirm={submit}
          onBack={() => setOpen(false)}
        />
      </FinanceSheet>
    </div>
  );
}
