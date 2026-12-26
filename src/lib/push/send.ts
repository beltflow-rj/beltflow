import { pushEndpoint } from "@/lib/push/endpoint";
import { encryptPush, type PushKeys } from "@/lib/push/encrypt";
import { type Vapid, vapidAuthorization } from "@/lib/push/vapid";

/**
 * O que aconteceu com um envio:
 * - sent: o serviço aceitou;
 * - gone: o aparelho não existe mais, e o cadastro dele sai;
 * - retry: o serviço recusou por enquanto, ou nem foi alcançado: certamente não entregou;
 * - unknown: sem resposta. Pode ter chegado, e por isso não se repete;
 * - failed: recusado de vez;
 * - blocked: só no e-mail. O provedor recusou a chave ou o domínio: o problema é nosso, e vale para todos.
 */
export type SendOutcome = "sent" | "gone" | "retry" | "unknown" | "failed" | "blocked";
export type SendResult = { outcome: SendOutcome; status: number | null; retryAfter: number | null };

/** Falhas em que a conexão nem se abriu: nada foi mandado. */
const NOT_CONNECTED = new Set([
  "ECONNREFUSED",
  "ENOTFOUND",
  "EAI_AGAIN",
  "ENETUNREACH",
  "EHOSTUNREACH",
  "UND_ERR_CONNECT_TIMEOUT",
]);

/** O resultado de um fetch que não teve resposta. Vale também para o e-mail. */
export function connectionFailure(error: unknown): SendResult {
  const cause =
    error instanceof Error ? (error.cause as { code?: unknown } | undefined) : undefined;
  const connected = !NOT_CONNECTED.has(String(cause?.code));
  return { outcome: connected ? "unknown" : "retry", status: null, retryAfter: null };
}

/** Retry-After em segundos: o número ou a data. */
export function retryAfterSeconds(headers: Headers, now = Date.now()): number | null {
  const raw = headers.get("retry-after")?.trim();
  if (!raw) return null;
  const seconds = /^\d{1,9}$/.test(raw) ? Number(raw) : Math.ceil((Date.parse(raw) - now) / 1000);
  return Number.isFinite(seconds) && seconds > 0 ? seconds : null;
}

/** Todo aviso sai com o mesmo tamanho. O maior de hoje tem uns 400 bytes. */
const PAD_TO = 1024;

export type PushTarget = PushKeys & { endpoint: string };
export type PushMessage = {
  payload: string;
  /** Por quantos segundos o serviço guarda a mensagem de um celular desligado. */
  ttl: number;
  /** Até 32 letras (base64url): a mensagem nova toma o lugar da igual que ainda não chegou. */
  topic: string;
};

export async function sendPush(
  target: PushTarget,
  message: PushMessage,
  vapid: Vapid,
  { fetch: send = fetch, timeoutMs = 6000 }: { fetch?: typeof fetch; timeoutMs?: number } = {},
): Promise<SendResult> {
  const refused: SendResult = { outcome: "gone", status: null, retryAfter: null };
  const url = pushEndpoint(target.endpoint);
  if (!url) return refused;
  let body: Buffer;
  try {
    body = encryptPush(message.payload, target, { padTo: PAD_TO });
  } catch (error) {
    if (error instanceof RangeError) return { ...refused, outcome: "failed" };
    // A chave do aparelho não serve: nenhum aviso chegaria nele.
    return refused;
  }
  let response: Response;
  try {
    response = await send(url, {
      method: "POST",
      headers: {
        Authorization: vapidAuthorization(vapid, url.origin),
        "Content-Encoding": "aes128gcm",
        "Content-Type": "application/octet-stream",
        TTL: String(Math.max(0, Math.floor(message.ttl))),
        Topic: message.topic,
        Urgency: "high",
      },
      body: new Uint8Array(body),
      // Um redirecionamento levaria o servidor para fora da lista.
      redirect: "manual",
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    return connectionFailure(error);
  }
  await response.body?.cancel().catch(() => undefined);
  const { status } = response;
  const retryAfter = retryAfterSeconds(response.headers);
  if (response.ok) return { outcome: "sent", status, retryAfter: null };
  if (status === 404 || status === 410) return { outcome: "gone", status, retryAfter: null };
  if (status === 429 || status >= 500) return { outcome: "retry", status, retryAfter };
  return { outcome: "failed", status, retryAfter: null };
}
