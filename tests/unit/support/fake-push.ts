import {
  createDecipheriv,
  createECDH,
  createPublicKey,
  hkdfSync,
  randomBytes,
  verify,
} from "node:crypto";
import { createServer, type IncomingHttpHeaders } from "node:http";
import type { AddressInfo } from "node:net";

/** Um celular de mentira: tem as chaves e abre a mensagem, como a RFC 8291 manda o aparelho fazer. */
export function fakePhone(privateKey?: Buffer, auth: Buffer = randomBytes(16)) {
  const pair = createECDH("prime256v1");
  if (privateKey) pair.setPrivateKey(privateKey);
  else pair.generateKeys();
  const own = pair.getPublicKey();
  const hkdf = (key: Buffer, salt: Buffer, info: Buffer | string, length: number) =>
    Buffer.from(hkdfSync("sha256", key, salt, info, length));
  return {
    keys: { p256dh: own.toString("base64url"), auth: auth.toString("base64url") },
    open(body: Buffer): string {
      const salt = body.subarray(0, 16);
      const size = body.readUInt32BE(16);
      const server = body.subarray(21, 21 + body.readUInt8(20));
      const content = body.subarray(21 + server.length);
      if (content.length > size) throw new Error("mais de um registro");
      const info = Buffer.concat([Buffer.from("WebPush: info\0"), own, server]);
      const secret = hkdf(pair.computeSecret(server), auth, info, 32);
      const decipher = createDecipheriv(
        "aes-128-gcm",
        hkdf(secret, salt, "Content-Encoding: aes128gcm\0", 16),
        hkdf(secret, salt, "Content-Encoding: nonce\0", 12),
      );
      decipher.setAuthTag(content.subarray(-16));
      const text = Buffer.concat([decipher.update(content.subarray(0, -16)), decipher.final()]);
      const end = text.lastIndexOf(2);
      if (end < 0 || text.subarray(end + 1).some((byte) => byte !== 0))
        throw new Error("fim errado");
      return text.subarray(0, end).toString("utf8");
    },
  };
}

/** Confere a assinatura do cabeçalho Authorization com a chave que vem nele, e devolve o que ele diz. */
export function readVapid(header: string): {
  valid: boolean;
  claims: Record<string, unknown>;
  key: string;
} {
  const [, token = "", key = ""] = /^vapid t=([\w.-]+), ?k=([\w-]+)$/.exec(header) ?? [];
  const [head = "", body = "", signature = ""] = token.split(".");
  const point = Buffer.from(key, "base64url");
  const publicKey = createPublicKey({
    format: "jwk",
    key: {
      kty: "EC",
      crv: "P-256",
      x: point.subarray(1, 33).toString("base64url"),
      y: point.subarray(33).toString("base64url"),
    },
  });
  const valid =
    Buffer.from(head, "base64url").toString() === '{"typ":"JWT","alg":"ES256"}' &&
    verify(
      "sha256",
      Buffer.from(`${head}.${body}`),
      { key: publicKey, dsaEncoding: "ieee-p1363" },
      Buffer.from(signature, "base64url"),
    );
  return { valid, claims: JSON.parse(Buffer.from(body, "base64url").toString()), key };
}

export type Received = { host: string; path: string; headers: IncomingHttpHeaders; body: Buffer };
type Reply = { status: number; headers?: Record<string, string> } | "silence" | "drop";

/**
 * Um serviço de avisos de mentira, em HTTP neste computador. O `fetch` devolvido leva para ele o que iria para a Apple, o
 * Google ou o Resend; qualquer outro endereço estoura. Nenhum pedido sai do computador.
 */
export async function fakePushService(
  reply: (request: Received) => Reply = () => ({ status: 201 }),
  /** Zero: qualquer porta livre. */
  listenOn = 0,
) {
  const received: Received[] = [];
  const server = createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on("data", (chunk: Buffer) => chunks.push(chunk));
    request.on("end", () => {
      const got: Received = {
        host: String(request.headers["x-real-host"]),
        path: request.url ?? "",
        headers: request.headers,
        body: Buffer.concat(chunks),
      };
      received.push(got);
      const answer = reply(got);
      if (answer === "silence") return;
      if (answer === "drop") return void request.socket.destroy();
      response.writeHead(answer.status, answer.headers).end();
    });
  });
  await new Promise<void>((resolve) => server.listen(listenOn, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  const send: typeof fetch = (input, init) => {
    const url = new URL(String(input));
    if (!/(\.push\.apple\.com|^fcm\.googleapis\.com|^api\.resend\.com)$/.test(url.hostname))
      throw new Error(`endereço fora do teste: ${url.hostname}`);
    const headers = new Headers(init?.headers);
    headers.set("x-real-host", url.host);
    return fetch(`http://127.0.0.1:${port}${url.pathname}${url.search}`, { ...init, headers });
  };
  return {
    received,
    port,
    fetch: send,
    close: () => {
      server.closeAllConnections();
      return new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}
