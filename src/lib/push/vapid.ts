import {
  createECDH,
  createHmac,
  createPrivateKey,
  hkdfSync,
  type KeyObject,
  sign,
} from "node:crypto";

// A identidade do servidor diante dos serviços de aviso (VAPID, RFC 8292): um JWT assinado com ES256 por endereço de
// serviço. A Apple pede para não o renovar mais de uma vez por hora: cada um vale 12 horas e é guardado na memória.

const LIFETIME_S = 12 * 60 * 60;
const RENEW_BEFORE_S = 60 * 60;

export type Vapid = {
  publicKey: string;
  subject: string;
  key: KeyObject;
  /** Só para o Topic, tirada da chave privada com um rótulo próprio: não é segredo novo para guardar. */
  topicKey: Buffer;
};

/**
 * As chaves das variáveis de ambiente, ou null: sem elas (ou com um par que não combina), os avisos no celular ficam
 * desligados e o resto do app funciona. Quem as cria é scripts/generate-vapid-keys.mjs.
 */
export function loadVapid(env: Record<string, string | undefined> = process.env): Vapid | null {
  const publicKey = env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() ?? "";
  const privateKey = env.VAPID_PRIVATE_KEY?.trim() ?? "";
  const subject = env.VAPID_SUBJECT?.trim() ?? "";
  // A Apple recusa outro formato (BadJwtToken).
  if (!publicKey || !privateKey || !/^(mailto:[^\s@]+@[^\s@]+|https:\/\/\S+)$/.test(subject))
    return null;
  try {
    const pair = createECDH("prime256v1");
    pair.setPrivateKey(Buffer.from(privateKey, "base64url"));
    const point = pair.getPublicKey();
    if (point.toString("base64url") !== publicKey) return null;
    const key = createPrivateKey({
      format: "jwk",
      key: {
        kty: "EC",
        crv: "P-256",
        d: privateKey,
        x: point.subarray(1, 33).toString("base64url"),
        y: point.subarray(33).toString("base64url"),
      },
    });
    const secret = Buffer.from(privateKey, "base64url");
    const topicKey = Buffer.from(hkdfSync("sha256", secret, "", "beltflow push topic", 32));
    return { publicKey, subject, key, topicKey };
  } catch {
    return null;
  }
}

/**
 * O cabeçalho Topic, que o serviço lê: um código que só este servidor sabe fazer. Avisos iguais do mesmo dia têm o mesmo, para
 * o novo tomar o lugar do que ainda não chegou; fora isso, não diz nada.
 */
export const pushTopic = (vapid: Vapid, subject: string): string =>
  createHmac("sha256", vapid.topicKey).update(subject, "utf8").digest("base64url").slice(0, 32);

const tokens = new Map<string, { value: string; expires: number }>();

/** O cabeçalho Authorization para um serviço (`origin` do endereço do aparelho). */
export function vapidAuthorization(vapid: Vapid, origin: string, nowMs = Date.now()): string {
  const now = Math.floor(nowMs / 1000);
  const id = `${vapid.publicKey} ${vapid.subject} ${origin}`;
  let token = tokens.get(id);
  if (!token || token.expires - now < RENEW_BEFORE_S || token.expires - now > LIFETIME_S) {
    const expires = now + LIFETIME_S;
    const part = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
    const text = `${part({ typ: "JWT", alg: "ES256" })}.${part({ aud: origin, exp: expires, sub: vapid.subject })}`;
    // ieee-p1363: os 64 bytes do JWT, e não o formato DER do OpenSSL.
    const signature = sign("sha256", Buffer.from(text), {
      key: vapid.key,
      dsaEncoding: "ieee-p1363",
    });
    token = { value: `${text}.${signature.toString("base64url")}`, expires };
    tokens.set(id, token);
  }
  return `vapid t=${token.value}, k=${vapid.publicKey}`;
}
