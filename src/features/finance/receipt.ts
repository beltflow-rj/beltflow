"use server";

import { requireAcademy } from "@/lib/data/academies";
import { getPaymentReceipt } from "@/lib/data/finance";
import { translateDbError } from "@/lib/errors";
import { receiptText, type WhatsappOffer, whatsappOffer } from "@/lib/finance/reminders";
import type { ActionState } from "@/lib/forms";
import { can } from "@/lib/permissions/roles";

/** O recibo pronto: o texto e a conversa de quem o recebe. */
export type ReceiptView = { text: string; whatsapp: WhatsappOffer };

/**
 * O recibo de um pagamento (Sprint 19a). Só lê: nada é gravado nem enviado. Vai ao navegador só quando a pessoa pede, um
 * por vez, e a academia vem do slug (requireAcademy). Bind: (slug, paymentId). Dono, administrador e financeiro.
 */
export async function paymentReceiptAction(
  slug: string,
  paymentId: string,
): Promise<ActionState<ReceiptView>> {
  const { academy, membership } = await requireAcademy(slug);
  if (!can.seeFinance(membership.role))
    return { status: "error", message: translateDbError({ message: "forbidden" }) };
  const found = await getPaymentReceipt(academy.id, paymentId);
  if (!found) return { status: "error", message: translateDbError({ message: "not_found" }) };
  if (found === "reversed")
    return {
      status: "error",
      message: "Este pagamento foi estornado e não tem recibo. Recarregue a página.",
    };
  const text = receiptText({ ...found.receipt, academyName: academy.name });
  return { status: "success", data: { text, whatsapp: whatsappOffer(found.contact, text) } };
}
