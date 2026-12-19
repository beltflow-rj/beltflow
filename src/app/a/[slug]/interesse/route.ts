import { type NextRequest, NextResponse } from "next/server";

import type { LeadErrorCode } from "@/components/site/lead-form-schema";
import { SITE_CONSENT_VERSION } from "@/components/site/legal";
import { fromThisSite } from "@/lib/http/same-origin";
import { clientIp, hashIpKey, leadIpSecret, rateLimitKey } from "@/lib/public/client-ip";
import {
  isMinorSelfSubmission,
  LEAD_BODY_MAX_BYTES,
  looksAutomated,
  publicLeadSchema,
  toLeadPayload,
} from "@/lib/public/lead-form";
import { submitPublicLead } from "@/lib/public/lead-intake";

// Sprint 07b, seção 4.3 do plano — POST do formulário "Agendar aula experimental" do site público.
//
// - Só POST (o Next responde 405 aos outros métodos); pedido de outro site: 403.
// - Corpo de até 16 KB, `application/x-www-form-urlencoded` (formulário sem JavaScript) ou
//   `application/json` (com JavaScript); Zod estrito (src/lib/public/lead-form.ts).
// - Honeypot preenchido ou envio em menos de 3 s: a MESMA resposta do sucesso, sem gravar.
// - "Para mim" com menos de 18: não grava (código `menor`).
// - O IP sai daqui só como HMAC-SHA256 (src/lib/public/client-ip.ts); o banco faz o limite por IP e
//   por academia, a quarentena e a deduplicação (submit_public_lead, pela chave de serviço isolada
//   em src/lib/public/lead-intake.ts). `rate_limited` vira o código `limite` (a mensagem do plano).
// - A resposta nunca repete o que foi digitado (só um código), vai com `Cache-Control: no-store`,
//   e esta rota NUNCA registra nada em log (nem o corpo, nem o IP).
// - Resposta: com JavaScript (`Accept: application/json` ou corpo JSON), JSON `{ ok: true }` ou
//   `{ ok: false, error }`; sem JavaScript, 303 para `/a/<slug>/obrigado` ou de volta para
//   `/a/<slug>?erro=<código>#agendar`. Os códigos são os de LEAD_ERROR_CODES (`dados`, `menor`,
//   `limite`, `falha`; a tela traduz).

export const runtime = "nodejs";

type Params = { params: Promise<{ slug: string }> };
type Mode = "json" | "form";

const SLUG = /^[a-z0-9](?:[a-z0-9-]{1,46}[a-z0-9])$/;
const NO_STORE = { "Cache-Control": "no-store" } as const;

export async function POST(request: NextRequest, { params }: Params) {
  const { slug: rawSlug } = await params;
  const slug = typeof rawSlug === "string" ? rawSlug.toLowerCase() : "";
  const mode = responseMode(request);

  if (!fromThisSite(request)) return failure(request, slug, mode, "falha", 403);
  if (!SLUG.test(slug)) return failure(request, slug, mode, "falha", 404);

  const type = (request.headers.get("content-type") ?? "").toLowerCase();
  const isJson = type.startsWith("application/json");
  const isForm = type.startsWith("application/x-www-form-urlencoded");
  if (!isJson && !isForm) return failure(request, slug, mode, "dados", 415);

  // O Content-Length pode faltar ou mentir: confere o declarado e, de novo, os bytes lidos.
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(declared) && declared > LEAD_BODY_MAX_BYTES)
    return failure(request, slug, mode, "dados", 413);
  let text: string;
  try {
    const bytes = await request.arrayBuffer();
    if (bytes.byteLength > LEAD_BODY_MAX_BYTES) return failure(request, slug, mode, "dados", 413);
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return failure(request, slug, mode, "dados", 400);
  }

  const fields = isJson ? readJson(text) : readForm(text);
  if (!fields) return failure(request, slug, mode, "dados", 400);

  // Robô: a resposta é igual à do sucesso, e nada vai ao banco.
  if (looksAutomated(fields, Date.now())) return success(request, slug, mode);
  if (isMinorSelfSubmission(fields)) return failure(request, slug, mode, "menor", 400);

  const parsed = publicLeadSchema(SITE_CONSENT_VERSION).safeParse(fields);
  if (!parsed.success) return failure(request, slug, mode, "dados", 400);

  const secret = leadIpSecret();
  if (!secret) return failure(request, slug, mode, "falha", 503);
  const ipHash = hashIpKey(rateLimitKey(clientIp(request.headers)), secret);

  const result = await submitPublicLead(slug, toLeadPayload(parsed.data), ipHash);
  if (result.ok) return success(request, slug, mode);
  switch (result.reason) {
    case "rate_limited":
      return failure(request, slug, mode, "limite", 429);
    case "not_found":
      return failure(request, slug, mode, "falha", 404);
    case "invalid":
      return failure(request, slug, mode, "dados", 400);
    default:
      return failure(request, slug, mode, "falha", 503);
  }
}

/** JSON para quem pediu JSON (o fetch da tela) ou mandou JSON; senão o formulário clássico. */
function responseMode(request: NextRequest): Mode {
  const accept = (request.headers.get("accept") ?? "").toLowerCase();
  const type = (request.headers.get("content-type") ?? "").toLowerCase();
  return accept.includes("application/json") || type.startsWith("application/json")
    ? "json"
    : "form";
}

/**
 * Campos do formulário: só nomes conhecidos, cada um uma vez, só texto. Nome desconhecido é
 * mantido (o Zod estrito recusa o envio inteiro); nome repetido recusa aqui.
 */
function readForm(text: string): Record<string, string> | null {
  const fields: Record<string, string> = Object.create(null);
  for (const [key, value] of new URLSearchParams(text)) {
    if (Object.hasOwn(fields, key)) return null;
    fields[key] = value;
  }
  return { ...fields };
}

/** Um objeto JSON com valores de texto (nada de lista, número ou objeto aninhado). */
function readJson(text: string): Record<string, string> | null {
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return null;
  }
  if (body === null || typeof body !== "object" || Array.isArray(body)) return null;
  const fields: Record<string, string> = {};
  for (const [key, value] of Object.entries(body as Record<string, unknown>)) {
    if (typeof value !== "string") return null;
    fields[key] = value;
  }
  return fields;
}

function success(request: NextRequest, slug: string, mode: Mode) {
  if (mode === "json") return NextResponse.json({ ok: true }, { status: 200, headers: NO_STORE });
  return seeOther(request, `/a/${slug}/obrigado`);
}

function failure(
  request: NextRequest,
  slug: string,
  mode: Mode,
  error: LeadErrorCode,
  status: number,
) {
  if (mode === "json")
    return NextResponse.json({ ok: false, error }, { status, headers: NO_STORE });
  // Slug fora do formato: volta para a raiz do site (a página dá o 404 de sempre).
  const base = SLUG.test(slug) ? `/a/${slug}` : "/";
  return seeOther(request, `${base}?erro=${error}#agendar`);
}

function seeOther(request: NextRequest, path: string) {
  const response = NextResponse.redirect(new URL(path, request.nextUrl.origin), 303);
  response.headers.set("Cache-Control", "no-store");
  return response;
}
