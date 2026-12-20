import type { ActionState } from "@/lib/forms";

// O que as telas da assinatura (Sprint 09a) recebem. As páginas montam as ações a partir de
// src/features/billing/actions.ts, já com o slug (e o id da fatura ou do pagamento) no bind: os
// componentes não leem o banco, não conhecem as RPCs e nunca mandam academy_id.

/**
 * Ação de formulário já com o slug (e os ids) no bind, como as outras telas do app. Aceita as ações
 * que devolvem dado junto (`ActionState<{ created: number }>`, `ActionState<{ paymentId }>`).
 */
export type FormAction = (
  prev: ActionState<never>,
  formData: FormData,
) => Promise<ActionState<unknown>>;
