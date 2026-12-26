import "server-only";

import { type PaymentPerson, personLabel } from "@/lib/finance/people";
import { createClient } from "@/lib/supabase/server";

/**
 * As pessoas da equipe, de agora e de antes, para o Financeiro dizer quem registrou e quem estornou (payment_people). O RLS
 * de profiles esconde quem saiu, e payments.recorded_by não tem FK: quem não está no mapa teve a conta apagada, e a tela diz
 * "conta removida".
 */
export async function getPaymentPeople(academyId: string): Promise<Map<string, PaymentPerson>> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("payment_people", { p_academy_id: academyId });
  if (error) throw new Error("Falha ao carregar quem registrou os pagamentos.");
  return new Map(
    (data ?? []).map((p) => {
      const name = p.full_name || null;
      return [p.user_id, { name, label: personLabel({ name, removed: p.removed }) }];
    }),
  );
}
