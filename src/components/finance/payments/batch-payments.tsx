"use client";

import { CircleAlert, ListChecks, Search } from "lucide-react";
import {
  startTransition,
  useActionState,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { ReadOnlyNotice, useAcademyReadOnly } from "@/components/app/academy-read-only";
import { Field, FormFields, FormMessage, focusReply } from "@/components/forms/form-parts";
import { SelectField } from "@/components/forms/select-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  BATCH_MAX,
  BATCH_MESSAGES,
  BATCH_UNANSWERED_CLOSED,
  BATCH_WAITING,
  batchQuestion,
  type BatchPayment,
  type BatchResult,
  batchUnansweredMessage,
  homonyms,
  invoiceLine,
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
  /** Todas as que faltam receber, por nome e da mais antiga para a mais nova. */
  invoices: PendingInvoice[];
  /** Hoje no fuso da academia: o último dia que a data aceita. */
  today: string;
  /** recordPaymentBatchAction com o slug no bind. */
  record: (batch: BatchPayment) => Promise<ActionState<BatchResult>>;
};

type Sending = { batch: BatchPayment; sent: PendingInvoice[] };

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
 */
export function BatchPayments({ slug, invoices, today, record }: Props) {
  const readOnly = useAcademyReadOnly() !== null;
  const [answer, send, pending] = useActionState<Answer, Sending>(
    async (before, sending) => {
      const state = await settleFormAction(() => record(sending.batch));
      // A recusa sem `data` (sessão, permissão) não fala do envio de antes. A da data fala: ele também foi recusado.
      const told = state.data || state.fieldErrors;
      const waiting = state.unanswered ? sending : told ? null : before.waiting;
      return { ...state, sent: sending.sent, waiting };
    },
    { status: "idle", sent: [], waiting: null },
  );
  const { waiting } = answer;
  const { requestId, renew } = useRequestId(answer);
  const [query, setQuery] = useState("");
  const [paidOn, setPaidOn] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("pix");
  const [marks, setMarks] = useState<ReadonlySet<string>>(new Set());
  const [open, setOpen] = useState(false);
  const [dateError, setDateError] = useState<string | null>(null);
  const [noneMarked, setNoneMarked] = useState(false);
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
    if (data) {
      const entered = data.recorded.map((r) => r.invoiceId);
      const gone = new Set([
        ...entered,
        ...data.left.filter((l) => !STAYS_MARKED.has(l.reason)).map((l) => l.invoiceId),
      ]);
      setMarks(new Set([...marks].filter((id) => !gone.has(id))));
      setRecorded({
        from: invoices,
        ids: new Set([...(recorded.from === invoices ? recorded.ids : []), ...entered]),
      });
    }
    setDateError(answer.fieldErrors?.paidOn?.[0] ?? null);
    // Sem resposta, a folha continua aberta: é nela que se tenta de novo.
    if (!answer.unanswered) setOpen(false);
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
  const repeated = useMemo(() => homonyms(invoices), [invoices]);
  const marked = waiting ? waiting.sent : list.filter((i) => marks.has(i.id));
  const shownMarked = shown.filter((i) => marks.has(i.id)).length;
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
    // Solta, a busca está no começo da lista, a menos de uma borda dele.
    if (bar.getBoundingClientRect().top - section.getBoundingClientRect().top > 2)
      section.scrollIntoView({ block: "start" });
  }, [query]);

  function review() {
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
    const batch: BatchPayment = {
      paidOn,
      method,
      requestId,
      items: marked.map((i) => ({ invoiceId: i.id, amountCents: i.balanceCents })),
    };
    startTransition(() => send(waiting ?? { batch, sent: marked }));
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
  const reply =
    answer.status === "idle" || answer.fieldErrors ? null : (
      <div ref={replyRef} tabIndex={-1} className="grid gap-4 rounded-2xl">
        {answer.message ? (
          // Cita o botão que está à vista: o da folha ou, com ela fechada, "Conferir".
          <FormMessage
            state={
              answer.unanswered
                ? {
                    ...answer,
                    message: open
                      ? batchUnansweredMessage(answer.sent.length)
                      : BATCH_UNANSWERED_CLOSED,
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
              repeated={homonyms([...invoices, ...answer.sent])}
            />
          </div>
        ) : null}
      </div>
    );

  if (list.length === 0 && !waiting) {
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
          Nenhuma mensalidade a receber com essa busca.
        </p>
      ) : (
        <ul className="grid min-w-0 divide-y">
          {shown.map((invoice) => (
            <PendingRow
              key={invoice.id}
              invoice={invoice}
              today={today}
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
      {open && answer.unanswered ? null : reply}
      {readOnly ? (
        <ReadOnlyNotice />
      ) : (
        <FormFields
          locked={pending || waiting !== null}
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
          <fieldset disabled={pending || waiting !== null} className="min-w-0">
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
            {waiting && !pending ? <p className="text-sm text-pretty">{BATCH_WAITING}</p> : null}
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0 text-sm leading-snug tabular-nums">
                <div aria-live="polite" className="text-pretty">
                  {full ? <p>{BATCH_MESSAGES.limitReached}</p> : null}
                  {full && marked.length === shownMarked ? null : (
                    <p>{markedCountText(marked.length, marked.length - shownMarked)}</p>
                  )}
                </div>
                <p className="font-bold">
                  <span className="sr-only">Total: </span>
                  {formatBRL(totalCents(marked))}
                </p>
              </div>
              <Button
                ref={reviewRef}
                type="button"
                variant="action"
                className="shrink-0"
                disabled={pending}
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
        {answer.unanswered ? reply : null}
        <ConfirmBatch
          lines={marked.map((i) => ({ id: i.id, text: invoiceLine(i, repeated) }))}
          pending={pending}
          onConfirm={submit}
          onBack={() => setOpen(false)}
        />
      </FinanceSheet>
    </div>
  );
}
