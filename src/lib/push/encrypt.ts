import { createCipheriv, createECDH, hkdfSync, randomBytes } from "node:crypto";

// A cifra da mensagem (RFC 8291, com o formato aes128gcm da RFC 8188), só com o crypto do Node. O serviço da Apple ou do
// Google entrega sem conseguir ler: a chave sai do segredo que está no aparelho. Os testes repetem o exemplo da RFC byte a
// byte (tests/unit/push-crypto.test.ts).

/** Um registro só, no tamanho que todo serviço aceita. O texto cabe em 3.993 bytes. */
const RECORD_SIZE = 4096;
export const PUSH_PAYLOAD_MAX = 3993;

export type PushKeys = { p256dh: string; auth: string };

const hkdf = (secret: Buffer, salt: Buffer, info: Buffer | string, length: number) =>
  Buffer.from(hkdfSync("sha256", secret, salt, info, length));

/** O corpo do envio. Lança erro se a chave do aparelho não for um ponto válido da curva. */
export function encryptPush(
  payload: string,
  keys: PushKeys,
  {
    padTo = 0,
    fixed,
  }: {
    /** Completa com zeros até este tamanho: quem entrega não descobre o assunto pelo tamanho. */
    padTo?: number;
    /** Só para os testes: em uso, cada mensagem tem um par de chaves e um sal novos. */
    fixed?: { salt: Buffer; privateKey: Buffer };
  } = {},
): Buffer {
  const text = Buffer.from(payload, "utf8");
  if (text.length > PUSH_PAYLOAD_MAX) throw new RangeError("push payload too large");
  const device = Buffer.from(keys.p256dh, "base64url");
  const auth = Buffer.from(keys.auth, "base64url");
  if (device.length !== 65 || auth.length !== 16) throw new TypeError("invalid push keys");

  const pair = createECDH("prime256v1");
  if (fixed) pair.setPrivateKey(fixed.privateKey);
  else pair.generateKeys();
  const own = pair.getPublicKey();
  const salt = fixed?.salt ?? randomBytes(16);

  const info = Buffer.concat([Buffer.from("WebPush: info\0"), device, own]);
  const secret = hkdf(pair.computeSecret(device), auth, info, 32);
  const key = hkdf(secret, salt, "Content-Encoding: aes128gcm\0", 16);
  const nonce = hkdf(secret, salt, "Content-Encoding: nonce\0", 12);

  const header = Buffer.alloc(21);
  salt.copy(header);
  header.writeUInt32BE(RECORD_SIZE, 16);
  header.writeUInt8(own.length, 20);
  const cipher = createCipheriv("aes-128-gcm", key, nonce);
  // 0x02: este é o último registro. Depois dele, só o enchimento.
  const end = Buffer.concat([Buffer.of(2), Buffer.alloc(Math.max(0, padTo - text.length))]);
  const body = Buffer.concat([cipher.update(text), cipher.update(end), cipher.final()]);
  return Buffer.concat([header, own, body, cipher.getAuthTag()]);
}
