import { type NextRequest, NextResponse } from "next/server";

import type { LeadErrorCode } from "@/components/site/lead-form-schema";
import { SITE_CONSENT_VERSION } from "@/components/site/legal";
import { fromThisSite } from "@/lib/http/same-origin";
import {
  clientIp,
  hashIpKey,
  leadIpSecret,
  rateLimitKey,
  wideRateLimitKey,
} from "@/lib/public/client-ip";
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
// - Corpo de até 16 KB (lido em stream e cortado ao passar, com ou sem `Content-Length`),
//   `application/x-www-form-urlencoded` (formulário sem JavaScript) ou `application/json` (com
//   JavaScript); Zod estrito (src/lib/public/lead-form.ts).
// - Honeypot preenchido, ou `started_at` sem a assinatura do servidor (`started_sig`), com menos
//   de 3 s ou mais de 24 h (src/lib/public/form-stamp.ts): a MESMA resposta do sucesso, sem gravar.
// - "Para mim" com menos de 18: não grava (código `menor`).
// - O IP sai daqui só como HMAC-SHA256 (src/lib/public/client-ip.ts): o do /64 (ou do IPv4) e, no
//   IPv6, o do /48; o banco faz o limite por IP, pelo prefixo largo e por academia, a quarentena e
//   a deduplicação (submit_public_lead, pela chave de serviço isolada
//   em src/lib/public/lead-intake.ts). `rate_limited` vira o código `limite` (a mensagem do plano).
// - A resposta nunca repete o que foi digitado (só um código) e vai com `Cache-Control: no-store`.
//   Esta rota nunca registra o corpo nem o IP. Quando a falha é do servidor (503), o log leva só uma
//   frase fixa, para ela não ficar calada: sem o LEAD_IP_HMAC_SECRET, sem IP confiável (servidor
//   de produção fora da Vercel), ou sem a chave de serviço ou o banco.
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

  // O Content-Length pode faltar ou mentir: confere o declarado e lê em stream, cortando ao passar.
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(declared) && declared > LEAD_BODY_MAX_BYTES)
    return failure(request, slug, mode, "dados", 413);
  const body = await readLimited(request, LEAD_BODY_MAX_BYTES);
  if (body === "too_large") return failure(request, slug, mode, "dados", 413);
  if (body === null) return failure(request, slug, mode, "dados", 400);

  const fields = isJson ? readJson(body) : readForm(body);
  if (!fields) return failure(request, slug, mode, "dados", 400);

  const secret = leadIpSecret();
  if (!secret) {
    console.error("lead intake: no ip hmac secret");
    return failure(request, slug, mode, "falha", 503);
  }

  // Robô: a resposta é igual à do sucesso, e nada vai ao banco.
  if (looksAutomated(fields, Date.now(), secret)) return success(request, slug, mode);
  if (isMinorSelfSubmission(fields)) return failure(request, slug, mode, "menor", 400);

  const parsed = publicLeadSchema(SITE_CONSENT_VERSION).safeParse(fields);
  if (!parsed.success) return failure(request, slug, mode, "dados", 400);

  const ip = clientIp(request.headers);
  if (ip === null) {
    // Só a frase fixa: nem IP, nem corpo, nem cabeçalhos.
    console.error("lead intake: no trusted client ip");
    return failure(request, slug, mode, "falha", 503);
  }
  const ipHash = hashIpKey(rateLimitKey(ip), secret);
  const wideKey = wideRateLimitKey(ip);
  const ipWideHash = wideKey === null ? null : hashIpKey(wideKey, secret);

  const result = await submitPublicLead(slug, toLeadPayload(parsed.data), ipHash, ipWideHash);
  if (result.ok) return success(request, slug, mode);
  switch (result.reason) {
    case "rate_limited":
      return failure(request, slug, mode, "limite", 429);
    case "not_found":
      return failure(request, slug, mode, "falha", 404);
    case "invalid":
      return failure(request, slug, mode, "dados", 400);
    default:
      console.error("lead intake: service key missing or database unavailable");
      return failure(request, slug, mode, "falha", 503);
  }
}

/**
 * O corpo em texto UTF-8, lido em stream e cortado assim que passar de `max` bytes (o
 * `Content-Length` pode faltar ou mentir). `too_large` acima do limite; `null` se não for UTF-8
 * válido ou a leitura falhar.
 */
async function readLimited(
  request: NextRequest,
  max: number,
): Promise<string | "too_large" | null> {
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > max) {
        await reader.cancel().catch(() => undefined);
        return "too_large";
      }
      chunks.push(value);
    }
  } catch {
    return null;
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return null;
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
