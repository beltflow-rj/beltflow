"use server";

import { revalidatePath } from "next/cache";

import { refuseOtherAccount } from "@/features/auth/other-account";
import { getCurrentUser } from "@/lib/auth/session";
import { todayIn } from "@/lib/classes/domain";
import { ROUTE_FILES } from "@/lib/classes/paths";
import { getMyAcademies, type MyAcademy } from "@/lib/data/academies";
import {
  type BatchInvoice,
  invoicesForBatch,
  lostBatchInvoices,
  paymentsBetween,
} from "@/lib/data/finance";
import { getAcademySettings } from "@/lib/data/students";
import { GENERIC_ERROR, translateDbError } from "@/lib/errors";
import {
  BATCH_MESSAGES,
  type BatchPayment,
  type BatchResult,
  type LeftInvoice,
  type LeftReason,
  type LostBatch,
  type PendingInvoice,
} from "@/lib/finance/batch-payments";
import { FINANCE_MESSAGES, fieldErrorState } from "@/lib/finance/form-data";
import { type ActionState, sqlNullable } from "@/lib/forms";
import { can } from "@/lib/permissions/roles";
import { createClient } from "@/lib/supabase/server";
import { batchPaymentSchema, lostBatchSchema } from "@/lib/validations/finance";

import { revalidateFinanceViews } from "./revalidate";

/** Quantas mensalidades vão ao banco ao mesmo tempo: record_payment só tranca a linha de cada uma. */
const GROUP = 5;
/** Depois disto, contado do começo da ação, nenhum grupo novo sai. */
const DEADLINE_MS = 8_000;

const NOT_FOUND = translateDbError({ message: "not_found" });

/** As recusas de record_payment que falam só daquela mensalidade. */
const LEFT_BY_ERROR: Readonly<Record<string, LeftReason>> = {
  invoice_paid: "paid",
  invoice_cancelled: "cancelled",
  payment_exceeds_balance: "changed",
  invalid_payment_date: "date",
  payment_request_mismatch: "mismatch",
};

/** As recusas que valem para o envio inteiro: insistir uma por uma só repetiria a mesma frase. */
function stopsTheBatch(error: { message: string; code?: string }): string | null {
  // PGRST301 a 303: a sessão venceu no meio, e a API recusou o pedido antes de chegar à função.
  if (error.message === "not_authenticated" || /^PGRST30[1-3]$/.test(error.code ?? ""))
    return BATCH_MESSAGES.sessionEnded;
  if (error.message === "academy_suspended" || error.message === "forbidden")
    return translateDbError({ message: error.message });
  return null;
}

type Answer =
  | { recorded: number }
  | { left: LeftReason; balanceCents?: number; payments?: LeftInvoice["payments"] }
  | { stop: string };

/**
 * O que se sabe de uma mensalidade só pela leitura, sem ir ao banco gravar. null: ela vai. A que este envio já
 * gravou (a resposta se perdeu) volta como registrada, também se a academia foi suspensa depois; com outros
 * dados, ou estornada, é a regra de record_payment (payment_request_mismatch).
 */
function known(
  invoice: BatchInvoice,
  { amountCents, stale }: BatchPayment["items"][number],
  batch: BatchPayment,
): Answer | null {
  const { sent, status, balanceCents } = invoice;
  if (sent) {
    const same =
      !sent.reversed &&
      sent.amountCents === amountCents &&
      sent.paidOn === batch.paidOn &&
      sent.method === batch.method;
    return same ? { recorded: sent.amountCents } : { left: "mismatch" };
  }
  if (status === "cancelled") return { left: "cancelled" };
  if (status === "paid") return { left: "paid" };
  return balanceCents === amountCents && !stale ? null : { left: "changed", balanceCents };
}

/**
 * A academia do endereço, para quem registra nela; senão, a frase da recusa. Sessão acabada volta como resposta: o
 * redirect jogaria fora as marcas. A de uma conta sem vínculo com a academia também, com a mesma frase, exista a
 * academia ou não: por isso getMyAcademies, e não requireAcademy, que troca a tela por "Página não encontrada".
 */
async function financeAcademy(
  slug: string,
): Promise<{ academy: MyAcademy } | { status: "error"; message: string }> {
  if (!(await getCurrentUser())) return { status: "error", message: BATCH_MESSAGES.sessionEnded };
  let academy: MyAcademy | undefined;
  try {
    academy = (await getMyAcademies()).find((a) => a.slug === slug);
  } catch {
    return { status: "error", message: GENERIC_ERROR };
  }
  if (!academy) return { status: "error", message: BATCH_MESSAGES.sessionEnded };
  if (!can.manageFinance(academy.role))
    return { status: "error", message: translateDbError({ message: "forbidden" }) };
  return { academy };
}

/**
 * Só lê: as mensalidades do envio que ficou sem resposta e a aba guardou, para a tela que recarregou mostrar o envio
 * inteiro e repeti-lo. A de outra academia não vem.
 */
export async function resumePaymentBatchAction(
  slug: string,
  input: LostBatch,
): Promise<ActionState<PendingInvoice[]>> {
  const allowed = await financeAcademy(slug);
  if (!("academy" in allowed)) return allowed;
  const parsed = lostBatchSchema.safeParse(input);
  if (!parsed.success) return { status: "error", message: GENERIC_ERROR };
  try {
    return {
      status: "success",
      data: await lostBatchInvoices(allowed.academy.id, parsed.data),
    };
  } catch {
    return { status: "error", message: GENERIC_ERROR };
  }
}

/**
 * Registra vários pagamentos do mesmo dia e da mesma forma (Sprint 17b), cada um no valor que faltava e a tela
 * mostrou. Antes da primeira gravação, confere tudo: papel, dados e se todas são desta academia. A que mudou de
 * valor, foi paga ou cancelada fica de fora, com o motivo, e as outras entram por record_payment, na ordem da
 * lista, cinco de cada vez. Fica de fora também a do aluno que já tem um pagamento deste dia que a tela não mostrou:
 * pode ser o mesmo Pix, registrado por um colega. Com o aviso à vista (`shown`), ela entra.
 *
 * `success`: o servidor disse o que houve com cada uma, e o próximo envio pode ter outro número. `error`: não
 * disse (recusa geral, ou alguma sem resposta clara), e a tela tenta de novo com o mesmo, que não repete nada;
 * o que entrou, se entrou, vem em `data`. `userId`: quem abriu a tela; com a sessão de outra conta, nada é gravado.
 */
export async function recordPaymentBatchAction(
  slug: string,
  userId: string,
  input: BatchPayment,
): Promise<ActionState<BatchResult>> {
  const startedAt = Date.now();
  const refused = await refuseOtherAccount(userId, "os pagamentos não foram registrados");
  if (refused) return refused;
  const allowed = await financeAcademy(slug);
  if (!("academy" in allowed)) return allowed;
  const { academy } = allowed;
  const parsed = batchPaymentSchema.safeParse(input);
  if (!parsed.success) {
    const [issue] = parsed.error.issues;
    if (issue?.path[0] === "paidOn") return fieldErrorState("paidOn", issue.message, {});
    // Um id ou um valor malformado não tem frase própria: a tela não os manda.
    const ofItems = issue?.path.length === 1 && issue.path[0] === "items";
    return { status: "error", message: ofItems ? issue.message : GENERIC_ERROR };
  }
  const batch = parsed.data;
  const ids = batch.items.map((i) => i.invoiceId);
  let today: string;
  let invoices: Map<string, BatchInvoice>;
  let sameDay: Awaited<ReturnType<typeof paymentsBetween>>;
  try {
    const [settings, found, payments] = await Promise.all([
      getAcademySettings(academy.id),
      invoicesForBatch(academy.id, ids, batch.requestId),
      paymentsBetween(academy.id, batch.paidOn, batch.paidOn),
    ]);
    today = todayIn(settings.timezone);
    invoices = found;
    sameDay = payments;
  } catch {
    return { status: "error", message: GENERIC_ERROR };
  }
  if (batch.paidOn > today) return fieldErrorState("paidOn", FINANCE_MESSAGES.paidOnFuture, {});
  if (ids.some((id) => !invoices.has(id))) return { status: "error", message: NOT_FOUND };

  const answers = new Map<string, Answer>();
  for (const item of batch.items) {
    const { invoiceId } = item;
    const invoice = invoices.get(invoiceId)!;
    // Os deste envio, no outro mês do mesmo aluno, não contam.
    const unseen = (sameDay.get(invoice.studentId) ?? [])
      .filter((p) => p.requestId !== batch.requestId && !batch.shown.includes(p.id))
      .map(({ id, paidOn, amountCents, method }) => ({ id, paidOn, amountCents, method }));
    const answer =
      known(invoice, item, batch) ??
      (unseen.length > 0 ? { left: "same_day" as const, payments: unseen } : null);
    if (answer) answers.set(invoiceId, answer);
  }

  const supabase = await createClient();
  async function record({ invoiceId, amountCents }: BatchPayment["items"][number]) {
    let answer: Answer = { left: "unconfirmed" };
    try {
      const { data, error } = await supabase.rpc("record_payment", {
        p_request_id: batch.requestId,
        p_invoice_id: invoiceId,
        p_amount_cents: amountCents,
        p_paid_on: batch.paidOn,
        p_method: batch.method,
        p_reference: sqlNullable<string>(null),
      });
      if (data && !error) answer = { recorded: amountCents };
      else if (error) {
        const stop = stopsTheBatch(error);
        const left = Object.hasOwn(LEFT_BY_ERROR, error.message)
          ? LEFT_BY_ERROR[error.message]
          : undefined;
        if (stop) answer = { stop };
        else if (left) answer = { left };
        // Registra no servidor o que não é nosso, sem dado de aluno.
        else translateDbError(error);
      }
    } catch {
      // Sem resposta: pode ter entrado.
    }
    answers.set(invoiceId, answer);
  }

  const queue = batch.items.filter((i) => !answers.has(i.invoiceId));
  let stop: string | null = null;
  for (let at = 0; at < queue.length && !stop; at += GROUP) {
    if (Date.now() - startedAt > DEADLINE_MS) break;
    const group = queue.slice(at, at + GROUP);
    await Promise.all(group.map(record));
    for (const { invoiceId } of group) {
      const answer = answers.get(invoiceId)!;
      if ("stop" in answer) stop ??= answer.stop;
    }
  }

  await readAgain(academy.id, batch, answers);
  const recorded: BatchResult["recorded"] = [];
  const left: LeftInvoice[] = [];
  for (const { invoiceId } of batch.items) {
    const answer = answers.get(invoiceId) ?? { left: "no_time" as const };
    if ("recorded" in answer) recorded.push({ invoiceId, amountCents: answer.recorded });
    else if ("left" in answer)
      left.push({
        ...{ invoiceId, reason: answer.left },
        ...{ balanceCents: answer.balanceCents, payments: answer.payments },
      });
  }

  // Recusa geral: uma frase só, sem lista, e a tela continua como está, com as marcas (não revalida: a academia
  // suspensa voltaria sem as caixinhas).
  if (stop) return { status: "error", message: stop, data: { recorded, left: [] } };

  revalidateFinanceViews(academy.slug);
  revalidatePath(ROUTE_FILES.studentPage, "page");
  const doubt = left.some((l) => l.reason === "unconfirmed");
  return { status: doubt ? "error" : "success", data: { recorded, left } };
}

const isLeft = (
  answer: Answer | undefined,
  reason: LeftReason,
): answer is Extract<Answer, { left: LeftReason }> =>
  answer !== undefined && "left" in answer && answer.left === reason;

/**
 * Relê quem mudou entre a leitura e a gravação, para a frase dizer o que falta agora, e quem ficou em dúvida: a que
 * entrou, com a resposta do banco perdida, vira registrada. Sem sinal dela, ou sem a releitura, a dúvida continua.
 */
async function readAgain(academyId: string, batch: BatchPayment, answers: Map<string, Answer>) {
  const items = batch.items.filter(({ invoiceId }) => {
    const answer = answers.get(invoiceId);
    // A que mudou antes da primeira leitura já tem o valor.
    return isLeft(answer, "unconfirmed") || (isLeft(answer, "changed") && !answer.balanceCents);
  });
  if (items.length === 0) return;
  let now: Map<string, BatchInvoice> | null = null;
  try {
    const ids = items.map((i) => i.invoiceId);
    now = await invoicesForBatch(academyId, ids, batch.requestId);
  } catch {
    // Sem a releitura, ninguém sabe: todas ficam em dúvida.
  }
  for (const item of items) {
    const { invoiceId } = item;
    const invoice = now?.get(invoiceId);
    const answer = invoice && known(invoice, item, batch);
    if (answer) answers.set(invoiceId, answer);
    // Mudou e voltou ao valor de antes: continua de fora, com o que falta agora.
    else if (invoice && isLeft(answers.get(invoiceId), "changed"))
      answers.set(invoiceId, { left: "changed", balanceCents: invoice.balanceCents });
    else answers.set(invoiceId, { left: "unconfirmed" });
  }
}
