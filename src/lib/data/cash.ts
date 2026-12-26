import "server-only";

import { addDaysIso, todayIn } from "@/lib/classes/domain";
import { profileNames } from "@/lib/data/finance";
import { type Cash, type CashPayment, type CashPeriod, groupCash } from "@/lib/finance/cash";
import { fetchAllRows } from "@/lib/paging";
import { createClient } from "@/lib/supabase/server";

// DAL do Caixa (Sprint 19a). Roda com a sessão do usuário: a RLS de payments (dono, admin e financeiro) decide, e a
// consulta filtra a academia além disso. O professor não chega aqui: quem chama confere can.seeFinance antes.

const CASH_ERROR = "Falha ao carregar o caixa.";

const CASH_COLUMNS =
  "id, amount_cents, paid_on, method, recorded_by, recorded_at, reversed_by, reversed_at, invoices!inner(student_id, competence, students!inner(full_name, registration_number))";

/**
 * Os pagamentos que entraram no período, estornados inclusive, e os de antes dele que foram estornados nele. Lê todas as
 * páginas, na ordem do registro: um pagamento gravado no meio da leitura entra no fim, e nenhum se perde.
 */
export async function getCash(
  academyId: string,
  { from, to }: Pick<CashPeriod, "from" | "to">,
  timezone: string,
): Promise<Cash> {
  const supabase = await createClient();
  const read = () =>
    supabase.from("payments").select(CASH_COLUMNS, { count: "exact" }).eq("academy_id", academyId);
  const [paid, reversedLater] = await Promise.all([
    fetchAllRows(
      (first, last) =>
        read()
          .gte("paid_on", from)
          .lte("paid_on", to)
          .order("recorded_at")
          .order("id")
          .range(first, last),
      CASH_ERROR,
    ),
    // O estorno guarda o instante, em UTC: lê um dia a mais de cada lado, e groupCash fica com o dia da academia.
    fetchAllRows(
      (first, last) =>
        read()
          .lt("paid_on", from)
          .gte("reversed_at", `${addDaysIso(from, -1)}T00:00:00Z`)
          .lt("reversed_at", `${addDaysIso(to, 2)}T00:00:00Z`)
          .order("recorded_at")
          .order("id")
          .range(first, last),
      CASH_ERROR,
    ),
  ]);
  const rows = [...paid, ...reversedLater].toSorted(
    (a, b) => b.paid_on.localeCompare(a.paid_on) || b.recorded_at.localeCompare(a.recorded_at),
  );
  const names = await profileNames(rows.flatMap((p) => [p.recorded_by, p.reversed_by]));
  const dayOf = (instant: string) => todayIn(timezone, new Date(instant));
  return groupCash(
    rows.map((p): CashPayment => ({
      id: p.id,
      studentId: p.invoices.student_id,
      studentName: p.invoices.students.full_name,
      registrationNumber: p.invoices.students.registration_number,
      competence: p.invoices.competence,
      amountCents: p.amount_cents,
      method: p.method,
      paidOn: p.paid_on,
      recordedBy: p.recorded_by,
      recordedByName: names.get(p.recorded_by) ?? null,
      recordedOn: dayOf(p.recorded_at),
      reversal: p.reversed_at
        ? {
            on: dayOf(p.reversed_at),
            byName: p.reversed_by ? (names.get(p.reversed_by) ?? null) : null,
          }
        : null,
    })),
    { from, to },
  );
}
