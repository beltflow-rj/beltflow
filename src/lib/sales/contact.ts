/** A mensagem que já vem escrita no WhatsApp. A pessoa lê e muda antes de enviar. */
export const SALES_MESSAGE = "Oi! Tenho uma academia de Jiu-Jitsu e quero conhecer a BeltFlow.";

/** 55, o DDD e o número: celular com o 9 ou fixo. */
const BR_PHONE = /^55[1-9]{2}(?:9\d{8}|[2-5]\d{7})$/;

/**
 * O link do botão "Quero conhecer", ou `null` sem um número que sirva: a página de vendas então não entra no ar
 * (src/lib/sales/gate.ts). Número errado não derruba o app, que é o mesmo das academias.
 */
export function salesWhatsappHref(raw: string | undefined): string | null {
  const digits = raw?.trim() ?? "";
  if (!BR_PHONE.test(digits)) return null;
  return `https://wa.me/${digits}?text=${encodeURIComponent(SALES_MESSAGE)}`;
}
