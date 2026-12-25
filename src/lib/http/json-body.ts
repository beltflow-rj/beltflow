import type { NextRequest } from "next/server";

import { fromThisSite } from "@/lib/http/same-origin";

/**
 * O corpo JSON que a própria página mandou a um Route Handler, ou a recusa: pedido de outro site, que não é JSON, com
 * mais de `max` letras ou quebrado. O tamanho declarado pode faltar ou mentir: o texto lido também é conferido, antes
 * de interpretar (SEC-AO-02).
 */
export async function readJsonBody(
  request: NextRequest,
  max: number,
): Promise<{ body: unknown } | { refusal: string; status: number }> {
  if (!fromThisSite(request)) return { refusal: "Pedido recusado.", status: 403 };
  const type = request.headers.get("content-type") ?? "";
  if (!type.toLowerCase().startsWith("application/json")) {
    return { refusal: "Pedido inválido.", status: 415 };
  }
  const tooBig = { refusal: "Pedido grande demais.", status: 413 };
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(declared) && declared > max) return tooBig;
  try {
    const text = await request.text();
    return text.length > max ? tooBig : { body: JSON.parse(text) as unknown };
  } catch {
    return { refusal: "Pedido inválido.", status: 400 };
  }
}

/** O campo, só se for do próprio objeto JSON (um array traria Array.prototype.entries, por exemplo). */
export function ownField(body: unknown, key: string): unknown {
  if (body === null || typeof body !== "object" || Array.isArray(body)) return undefined;
  return Object.hasOwn(body, key) ? (body as Record<string, unknown>)[key] : undefined;
}
