import "server-only";

import { revalidatePath } from "next/cache";

import { actionsPath } from "@/lib/actions/domain";
import { homePath, studentPath } from "@/lib/classes/paths";
import { batchPaymentsPath, financePath, financePlansPath } from "@/lib/finance/paths";

/** O que mostra dinheiro: Financeiro, planos, início (painel), Ações e, se houver, a ficha do aluno. */
export function revalidateFinanceViews(slug: string, studentId?: string | null) {
  revalidatePath(financePath(slug));
  revalidatePath(batchPaymentsPath(slug));
  revalidatePath(financePlansPath(slug));
  revalidatePath(homePath(slug));
  revalidatePath(actionsPath(slug));
  if (studentId) revalidatePath(studentPath(slug, studentId));
}
