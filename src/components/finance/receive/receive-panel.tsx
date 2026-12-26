"use client";

import { ArrowLeft, HandCoins, LoaderCircle, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import {
  type FormEvent,
  startTransition,
  useActionState,
  useEffect,
  useRef,
  useState,
} from "react";
import { flushSync } from "react-dom";

import { ReadOnlyNotice, useAcademyReadOnly } from "@/components/app/academy-read-only";
import { useDayChange } from "@/components/app/day-change";
import { useOpenedBy } from "@/components/app/opened-by";
import { focusReply, FormMessage } from "@/components/forms/form-parts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { findOpenInvoicesAction, receivePaymentAction } from "@/features/finance/receive";
import { homePath } from "@/lib/classes/paths";
import {
  byStudent,
  has,
  OPEN_PER_STUDENT,
  type OpenInvoice,
  paymentSentence,
  RECEIVE_MESSAGES,
  type ReceiveResult,
  type ReceiveSearch,
} from "@/lib/finance/receive";
import { type ActionState, settleFormAction } from "@/lib/forms";
import { formatRegistration } from "@/lib/students/domain";
import { cn } from "@/lib/utils";

import { type Draft, RECEIVE_FORM_ID, ReceiveForm } from "./receive-form";
import { type Done, receiveButtonId, ReceiveRow } from "./receive-row";

/** Um envio: a mensalidade como estava na tela, o que foi escolhido e o número, que só muda num envio novo. */
type Sending = Draft & { invoice: OpenInvoice; requestId: string };
type Answer = ActionState<ReceiveResult> & {
  sent: Sending | null;
  /** O envio ficou sem resposta e pode ter entrado: até o servidor dizer, só ele sai de novo. */
  waiting: Sending | null;
};

const sentenceOf = ({ invoice, amountCents, method, paidOn }: Sending, today: string) =>
  paymentSentence(invoice, { amountCents, method, paidOn }, today);

/**
 * "Receber" (Sprint 19c): o professor que o dono liberou acha a mensalidade, confere e dá baixa. Com `studentId`, na ficha:
 * sem busca, e o que falta só vem quando ele pede.
 *
 * A busca sai no botão ou no Enter, nunca a cada letra: há um limite por hora. Depois de registrar, a linha muda aqui, sem
 * buscar de novo. O número do envio nasce quando o formulário abre; sem resposta, tudo para, e só o mesmo envio sai de
 * novo, para não entrar em dobro.
 */
export function ReceivePanel({
  slug,
  today,
  yesterday,
  timezone,
  studentId = null,
}: {
  slug: string;
  /** Hoje e ontem na academia: os únicos dias que o professor registra. */
  today: string;
  yesterday: string;
  /** O fuso da academia: o dia vira nele, e não no do aparelho. */
  timezone: string;
  studentId?: string | null;
}) {
  const router = useRouter();
  const readOnly = useAcademyReadOnly() !== null;
  const openedBy = useOpenedBy();
  const [query, setQuery] = useState("");
  const [invoices, setInvoices] = useState<OpenInvoice[] | null>(null);
  const [done, setDone] = useState<Readonly<Record<string, Done>>>({});
  const [form, setForm] = useState<{ invoiceId: string; requestId: string; opened: number } | null>(
    null,
  );
  const searchRef = useRef<HTMLInputElement>(null);
  const resultsRef = useRef<HTMLDivElement>(null);

  const [found, find, searching] = useActionState<ActionState<ReceiveSearch>, string>(
    (_, search) =>
      settleFormAction(() => findOpenInvoicesAction(slug, studentId, openedBy, search), undefined, {
        saves: false,
      }),
    { status: "idle" },
  );
  const [answer, send, pending] = useActionState<Answer, Sending>(
    async (prev, sending) => {
      const fields = new FormData();
      fields.set("requestId", sending.requestId);
      fields.set("amount", sending.amount);
      fields.set("paidOn", sending.paidOn);
      fields.set("method", sending.method);
      fields.set("seenToday", today);
      // O mesmo envio de novo vale com a data de antes, também depois da meia-noite: se já entrou, foi com ela.
      if (prev.waiting) fields.set("again", "1");
      const state = await settleFormAction(() =>
        receivePaymentAction(slug, sending.invoice.id, openedBy, fields),
      );
      const told = state.status === "success" || has(state.data, "refused");
      const doubt = state.unanswered || (prev.waiting !== null && !told);
      return {
        ...state,
        ...(state.unanswered ? { message: RECEIVE_MESSAGES.unanswered } : {}),
        sent: sending,
        waiting: doubt ? sending : null,
      };
    },
    { status: "idle", sent: null, waiting: null },
  );

  const [seenSearch, setSeenSearch] = useState(found);
  if (seenSearch !== found) {
    setSeenSearch(found);
    setInvoices(found.data && "invoices" in found.data ? found.data.invoices : null);
    setDone({});
    setForm(null);
  }
  const [seenAnswer, setSeenAnswer] = useState(answer);
  if (seenAnswer !== answer) {
    setSeenAnswer(answer);
    const { sent, data } = answer;
    if (answer.status === "success" && sent && data && "paymentId" in data) {
      // Do banco: com a tela aberta, outra pessoa pode ter recebido uma parte.
      const left = data.balanceCents;
      setForm(null);
      setInvoices(
        (all) =>
          all?.map((i) =>
            i.id === sent.invoice.id
              ? { ...i, balanceCents: left ?? i.balanceCents, partial: true }
              : i,
          ) ?? null,
      );
      setDone((all) => ({
        ...all,
        [sent.invoice.id]: {
          paymentId: data.paymentId,
          amountCents: sent.amountCents,
          leftCents: left,
          state: {
            status: "success",
            message: `Pagamento registrado. ${sentenceOf(sent, today)}`,
          },
        },
      }));
    }
  }

  const { waiting } = answer;
  const stopped = pending || waiting !== null;
  useDayChange(today, timezone, stopped);
  const dayRefused = has(answer.data, "dayChanged");
  useEffect(() => {
    if (dayRefused) router.refresh();
  }, [answer, dayRefused, router]);

  useEffect(() => {
    if (found.status === "success") focusReply(resultsRef.current);
  }, [found]);

  if (has(found.data, "removed") || has(answer.data, "removed"))
    return (
      <Removed
        slug={slug}
        message={waiting ? RECEIVE_MESSAGES.removedInDoubt : RECEIVE_MESSAGES.removed}
      />
    );
  if (readOnly) return <ReadOnlyNotice />;

  const search = (event?: FormEvent) => {
    event?.preventDefault();
    if (searching || stopped) return;
    startTransition(() => find(query));
  };
  const open = (invoice: OpenInvoice) => {
    // A falha que não diz se gravou mantém o número: com outro, o que já entrou entraria de novo.
    const { sent, status, data } = answer;
    const inDoubt = status === "error" && sent?.invoice.id === invoice.id && !has(data, "refused");
    const requestId = inDoubt ? sent.requestId : crypto.randomUUID();
    flushSync(() => setForm({ invoiceId: invoice.id, requestId, opened: Date.now() }));
    // O formulário, e não o campo do valor: no celular, o teclado cobriria as formas de pagamento.
    const element = document.getElementById(RECEIVE_FORM_ID);
    element?.focus({ preventScroll: true });
    element?.scrollIntoView({ block: "nearest" });
  };
  const close = (invoiceId: string) => {
    flushSync(() => setForm(null));
    document.getElementById(receiveButtonId(invoiceId))?.focus();
  };
  const again = () => {
    flushSync(() => {
      setQuery("");
      setInvoices(null);
      setDone({});
    });
    searchRef.current?.focus();
    searchRef.current?.scrollIntoView({ block: "center" });
  };

  return (
    <div className="grid min-w-0 gap-5">
      {studentId ? (
        invoices === null ? (
          <form onSubmit={search}>
            <SearchButton searching={searching} label="Ver o que falta pagar" />
          </form>
        ) : null
      ) : (
        <form role="search" onSubmit={search} className="grid min-w-0 gap-1.5">
          <Label htmlFor="receive-search">Nome do aluno, do responsável ou matrícula</Label>
          <div className="flex min-w-0 gap-2">
            {/* Fora do endereço da página: o nome procurado não fica no histórico do navegador. */}
            <Input
              ref={searchRef}
              id="receive-search"
              type="search"
              enterKeyHint="search"
              autoComplete="off"
              maxLength={120}
              value={query}
              disabled={stopped}
              aria-describedby="receive-search-hint"
              onChange={(event) => setQuery(event.target.value)}
              className="bg-card h-12 min-w-0 flex-1 rounded-full px-4 text-base"
            />
            <SearchButton searching={searching} label="Buscar" disabled={stopped} />
          </div>
          <p id="receive-search-hint" className="text-muted-foreground text-xs">
            Pelo menos 3 letras, do começo do nome ou do sobrenome.
          </p>
        </form>
      )}

      {found.status === "error" && !searching ? <FormMessage state={found} /> : null}

      <div
        ref={resultsRef}
        tabIndex={-1}
        role="group"
        aria-label="Mensalidades em aberto"
        className="grid min-w-0 gap-4 outline-none empty:hidden"
      >
        {invoices?.length === 0 ? (
          <p role="status" className="font-bold">
            {studentId ? RECEIVE_MESSAGES.noneForStudent : RECEIVE_MESSAGES.noneFound}
          </p>
        ) : null}
        {byStudent(invoices ?? []).map((own) => {
          const [{ studentId: id, studentName, registrationNumber, guardianName }] = own as [
            OpenInvoice,
          ];
          return (
            <section
              key={id}
              aria-label={studentName}
              className={cn(
                "min-w-0",
                studentId
                  ? "rounded-2xl border"
                  : "bg-card shadow-card ring-foreground/[0.06] rounded-(--radius-card) ring-1",
              )}
            >
              {studentId ? null : (
                <div className="px-4 pt-4 sm:px-6">
                  <h2 className="text-lg leading-tight font-extrabold wrap-anywhere">
                    {studentName}
                  </h2>
                  <p className="text-muted-foreground mt-0.5 text-sm wrap-anywhere">
                    Matrícula {formatRegistration(registrationNumber)}
                    {guardianName ? `. Responsável: ${guardianName}` : ""}
                  </p>
                </div>
              )}
              <ul className="divide-border/70 divide-y">
                {own.map((invoice) => (
                  <ReceiveRow
                    key={invoice.id}
                    slug={slug}
                    invoice={invoice}
                    done={done[invoice.id]}
                    disabled={stopped || searching}
                    onReceive={form?.invoiceId === invoice.id ? null : () => open(invoice)}
                  >
                    {form?.invoiceId === invoice.id ? (
                      <ReceiveForm
                        key={form.opened}
                        slug={slug}
                        invoice={invoice}
                        today={today}
                        yesterday={yesterday}
                        pending={pending}
                        waiting={waiting !== null}
                        reply={
                          answer.status === "error" && answer.sent?.requestId === form.requestId
                            ? answer
                            : null
                        }
                        onSend={(draft) =>
                          startTransition(() =>
                            send(waiting ?? { ...draft, invoice, requestId: form.requestId }),
                          )
                        }
                        onClose={() => close(invoice.id)}
                      />
                    ) : null}
                  </ReceiveRow>
                ))}
              </ul>
              {own.length === OPEN_PER_STUDENT ? (
                <p className="text-muted-foreground border-t px-4 py-3 text-sm sm:px-6">
                  Aqui estão as {OPEN_PER_STUDENT} mensalidades mais antigas.
                </p>
              ) : null}
            </section>
          );
        })}
        {!studentId && Object.keys(done).length > 0 ? (
          <Button
            type="button"
            variant="action"
            className="w-full sm:w-fit"
            disabled={stopped}
            onClick={again}
          >
            Registrar outro
            <HandCoins aria-hidden />
          </Button>
        ) : null}
      </div>
    </div>
  );
}

function SearchButton({
  searching,
  label,
  disabled = false,
}: {
  searching: boolean;
  label: string;
  disabled?: boolean;
}) {
  return (
    <Button
      type="submit"
      className="h-12 shrink-0 rounded-full px-5"
      disabled={searching || disabled}
    >
      {searching ? <LoaderCircle className="animate-spin" aria-hidden /> : <Search aria-hidden />}
      {searching ? "Buscando…" : label}
    </Button>
  );
}

/** A marca foi desligada com a tela aberta: nenhum valor fica à vista. */
function Removed({ slug, message }: { slug: string; message: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => focusReply(ref.current), []);
  return (
    <div ref={ref} tabIndex={-1} className="grid justify-items-start gap-4 outline-none">
      <FormMessage state={{ status: "error", message }} focus={false} />
      <Button asChild className="h-12 rounded-full px-5">
        {/* Link comum: a página inteira volta do servidor, e o menu já vem sem "Receber". */}
        <a href={homePath(slug)}>
          <ArrowLeft aria-hidden />
          Voltar ao início
        </a>
      </Button>
    </div>
  );
}
