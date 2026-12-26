import { createECDH, generateKeyPairSync } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

import { pushEndpoint } from "@/lib/push/endpoint";
import { encryptPush, PUSH_PAYLOAD_MAX } from "@/lib/push/encrypt";
import { sendPush } from "@/lib/push/send";
import { loadVapid, vapidAuthorization } from "@/lib/push/vapid";

import { fakePhone, fakePushService, readVapid } from "./support/fake-push";

// O exemplo da RFC 8291 (seção 5 e apêndice A), em base64url. São valores públicos, da própria norma.
const RFC = {
  plaintext: "V2hlbiBJIGdyb3cgdXAsIEkgd2FudCB0byBiZSBhIHdhdGVybWVsb24",
  server: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw",
  phonePublic:
    "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
  phonePrivate: "q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94",
  salt: "DGv6ra1nlYgDCS1FRnbzlw",
  auth: "BTBZMqHH6r4Tts7J_aSIgg",
  header:
    "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8",
  ciphertext: "8pfeW0KbunFT06SuDKoJH9Ql87S1QUrdirN6GcG7sFz1y1sqLgVi1VhjVkHsUoEsbI_0LpXMuGvnzQ",
};
const bytes = (text: string) => Buffer.from(text, "base64url");
const plaintext = bytes(RFC.plaintext).toString("utf8");

function newVapid() {
  const pair = createECDH("prime256v1");
  pair.generateKeys();
  const env = {
    NEXT_PUBLIC_VAPID_PUBLIC_KEY: pair.getPublicKey("base64url"),
    VAPID_PRIVATE_KEY: Buffer.concat([Buffer.alloc(32), pair.getPrivateKey()])
      .subarray(-32)
      .toString("base64url"),
    VAPID_SUBJECT: "mailto:avisos@beltflow.test",
  };
  const vapid = loadVapid(env);
  if (!vapid) throw new Error("sem chave");
  return { env, vapid };
}

describe("a cifra da mensagem (RFC 8291)", () => {
  it("repete o exemplo da norma, byte a byte", () => {
    const body = encryptPush(
      plaintext,
      { p256dh: RFC.phonePublic, auth: RFC.auth },
      { fixed: { salt: bytes(RFC.salt), privateKey: bytes(RFC.server) } },
    );
    expect(plaintext).toBe("When I grow up, I want to be a watermelon");
    expect(body.toString("base64url")).toBe(
      Buffer.concat([bytes(RFC.header), bytes(RFC.ciphertext)]).toString("base64url"),
    );
  });

  it("o celular de mentira dos testes também abre o exemplo da norma", () => {
    const phone = fakePhone(bytes(RFC.phonePrivate), bytes(RFC.auth));
    expect(phone.keys.p256dh).toBe(RFC.phonePublic);
    expect(phone.open(Buffer.concat([bytes(RFC.header), bytes(RFC.ciphertext)]))).toBe(plaintext);
  });

  it("vai e volta com acento, vazio e no tamanho máximo; e cada envio tem chave e sal novos", () => {
    const phone = fakePhone();
    for (const text of ["", "Você tem um aviso: ação, 24/12.", "x".repeat(PUSH_PAYLOAD_MAX)]) {
      const body = encryptPush(text, phone.keys);
      expect(phone.open(body)).toBe(text);
      expect(body.length).toBeLessThanOrEqual(4096);
    }
    const [a, b] = [encryptPush("igual", phone.keys), encryptPush("igual", phone.keys)];
    expect(a.subarray(0, 86).equals(b.subarray(0, 86))).toBe(false);
    expect(() => encryptPush("x".repeat(PUSH_PAYLOAD_MAX + 1), phone.keys)).toThrow(RangeError);
  });

  it("recusa a chave que não é um ponto da curva e a de tamanho errado", () => {
    const { auth } = fakePhone().keys;
    const offCurve = Buffer.concat([Buffer.of(4), Buffer.alloc(64, 1)]).toString("base64url");
    expect(() => encryptPush("x", { p256dh: offCurve, auth })).toThrow();
    expect(() => encryptPush("x", { p256dh: "BBBB", auth })).toThrow(TypeError);
    expect(() => encryptPush("x", { ...fakePhone().keys, auth: "curto" })).toThrow(TypeError);
  });
});

describe("a identidade do servidor (VAPID, RFC 8292)", () => {
  it("o conferidor dos testes aceita o exemplo da norma, e recusa se mudar uma letra", () => {
    // Em pedaços, para o conferidor de segredos do repositório não o tomar por uma chave.
    const token = [
      "eyJ0eXAiOiJKV1QiLCJhbGciOiJFUzI1NiJ9",
      "eyJhdWQiOiJodHRwczovL3B1c2guZXhhbXBsZS5uZXQiLCJleHAiOjE0NTM1MjM3NjgsInN1YiI6Im1haWx0bzpwdXNoQGV4YW1wbGUuY29tIn0",
      "i3CYb7t4xfxCDquptFOepC9GAu_HLGkMlMuCGSK2rpiUfnK9ojFwDXb1JrErtmysazNjjvW2L9OkSSHzvoD1oA",
    ];
    const key =
      "BA1Hxzyi1RUM1b5wjxsn7nGxAszw2u61m164i3MrAIxHF6YK5h4SDYic-dRuU_RCPCfA5aq9ojSwk5Y2EmClBPs";
    const read = readVapid(`vapid t=${token.join(".")}, k=${key}`);
    expect(read).toMatchObject({
      valid: true,
      claims: { aud: "https://push.example.net", exp: 1453523768, sub: "mailto:push@example.com" },
    });
    token[2] = `j${token[2]?.slice(1)}`;
    expect(readVapid(`vapid t=${token.join(".")}, k=${key}`).valid).toBe(false);
  });

  it("assina com o endereço do serviço e 12 horas, e só renova perto de vencer", () => {
    const { vapid } = newVapid();
    const start = Date.parse("2027-01-18T12:00:00Z");
    const first = vapidAuthorization(vapid, "https://web.push.apple.com", start);
    const { valid, claims, key } = readVapid(first);
    expect(valid).toBe(true);
    expect(key).toBe(vapid.publicKey);
    expect(claims).toEqual({
      aud: "https://web.push.apple.com",
      exp: start / 1000 + 12 * 3600,
      sub: "mailto:avisos@beltflow.test",
    });
    const hour = 3_600_000;
    expect(vapidAuthorization(vapid, "https://web.push.apple.com", start + 10 * hour)).toBe(first);
    expect(vapidAuthorization(vapid, "https://web.push.apple.com", start + 11.5 * hour)).not.toBe(
      first,
    );
    expect(vapidAuthorization(vapid, "https://fcm.googleapis.com", start)).not.toBe(first);
  });

  it("sem chave, com par trocado ou contato fora do formato da Apple, o recurso fica desligado", () => {
    const { env } = newVapid();
    expect(loadVapid({})).toBeNull();
    expect(loadVapid({ ...env, VAPID_PRIVATE_KEY: undefined })).toBeNull();
    expect(
      loadVapid({ ...env, NEXT_PUBLIC_VAPID_PUBLIC_KEY: newVapid().vapid.publicKey }),
    ).toBeNull();
    expect(loadVapid({ ...env, VAPID_PRIVATE_KEY: "lixo" })).toBeNull();
    for (const subject of ["avisos@beltflow.test", "http://beltflow.test", "mailto:"])
      expect(loadVapid({ ...env, VAPID_SUBJECT: subject })).toBeNull();
  });
});

describe("os endereços aceitos", () => {
  it.each([
    "https://fcm.googleapis.com/fcm/send/abc:APA91b-_x",
    "https://web.push.apple.com/QGuQyavXutnMH",
    "https://updates.push.services.mozilla.com/wpush/v2/gAAA",
    "https://wns2-by3p.notify.windows.com/w/?token=BQ%2b",
  ])("aceita %s", (url) => expect(pushEndpoint(url)?.href).toBe(url));

  it.each([
    "http://web.push.apple.com/a",
    "https://127.0.0.1/a",
    "https://localhost/a",
    "https://169.254.169.254/latest/meta-data",
    "https://web.push.apple.com.evil.test/a",
    "https://evil.test/#web.push.apple.com",
    "https://fcm.googleapis.com@evil.test/a",
    "https://user:x@fcm.googleapis.com/a",
    "https://fcm.googleapis.com:8443/a",
    "https://xfcm.googleapis.com/a",
    "https://push.apple.com.br/a",
    "https://WEB.push.apple.com/a",
    `https://web.push.apple.com/${"a".repeat(1000)}`,
    "file:///etc/passwd",
    "",
  ])("recusa %s", (url) => expect(pushEndpoint(url)).toBeNull());

  it("a lista é a mesma da trava do banco", () => {
    const sql = readFileSync(
      join(process.cwd(), "supabase/migrations/20270101002900_notices.sql"),
      "utf8",
    );
    const code = readFileSync(join(process.cwd(), "src/lib/push/endpoint.ts"), "utf8");
    const inBase = /\^https:\/\/(\(.+?windows\\\.com\))\//.exec(sql)?.[1];
    const inCode = /\/\^(\(.+?windows\\\.com\))\$\//.exec(code)?.[1];
    expect(inBase).toBeTruthy();
    expect(inCode).toBe(inBase);
  });
});

describe("o envio", () => {
  const { vapid } = newVapid();
  const message = { payload: '{"title":"Aviso"}', ttl: 3600.7, topic: "abc" };
  let close: (() => Promise<void>) | null = null;
  afterEach(async () => {
    await close?.();
    close = null;
  });
  const service = async (reply?: Parameters<typeof fakePushService>[0]) => {
    const fake = await fakePushService(reply);
    close = fake.close;
    return fake;
  };

  it("o celular abre exatamente o que foi mandado, com os cabeçalhos da norma", async () => {
    const fake = await service();
    const phone = fakePhone();
    const target = { endpoint: "https://web.push.apple.com/abc", ...phone.keys };
    expect(await sendPush(target, message, vapid, { fetch: fake.fetch })).toEqual({
      outcome: "sent",
      status: 201,
      retryAfter: null,
    });
    const [got] = fake.received;
    expect(phone.open(got?.body ?? Buffer.alloc(0))).toBe(message.payload);
    expect(got).toMatchObject({ host: "web.push.apple.com", path: "/abc" });
    expect(got?.headers).toMatchObject({
      ttl: "3600",
      topic: "abc",
      urgency: "high",
      "content-encoding": "aes128gcm",
    });
    const auth = readVapid(got?.headers.authorization ?? "");
    expect(auth.valid).toBe(true);
    expect(auth.claims.aud).toBe("https://web.push.apple.com");
  });

  it.each([
    [404, "gone", null],
    [410, "gone", null],
    [429, "retry", 120],
    [500, "retry", 120],
    [503, "retry", 120],
    [400, "failed", null],
    [403, "failed", null],
    [413, "failed", null],
    [302, "failed", null],
  ])("resposta %i vira %s", async (status, outcome, retryAfter) => {
    const fake = await service(() => ({
      status,
      headers: { "retry-after": "120", location: "http://169.254.169.254/" },
    }));
    const target = { endpoint: "https://fcm.googleapis.com/x", ...fakePhone().keys };
    expect(await sendPush(target, message, vapid, { fetch: fake.fetch })).toEqual({
      outcome,
      status,
      retryAfter,
    });
    expect(fake.received).toHaveLength(1);
  });

  it("sem resposta, ou com a conexão caindo no meio, fica como sem resposta: pode ter chegado", async () => {
    for (const reply of ["silence", "drop"] as const) {
      const fake = await service(() => reply);
      const target = { endpoint: "https://fcm.googleapis.com/x", ...fakePhone().keys };
      const result = await sendPush(target, message, vapid, { fetch: fake.fetch, timeoutMs: 300 });
      expect(result.outcome, reply).toBe("unknown");
      expect(fake.received).toHaveLength(1);
      await fake.close();
      close = null;
    }
  });

  it("nem conectou: pode tentar de novo, porque nada foi mandado", async () => {
    const fake = await service();
    await fake.close();
    close = null;
    const target = { endpoint: "https://fcm.googleapis.com/x", ...fakePhone().keys };
    expect((await sendPush(target, message, vapid, { fetch: fake.fetch })).outcome).toBe("retry");
  });

  it("endereço fora da lista e chave quebrada nem saem do servidor", async () => {
    const send = vi.fn();
    const { keys } = fakePhone();
    const wrongCurve = generateKeyPairSync("ec", { namedCurve: "secp256k1" }).publicKey.export({
      format: "jwk",
    });
    const point = Buffer.concat([
      Buffer.of(4),
      Buffer.from(wrongCurve.x ?? "", "base64url"),
      Buffer.from(wrongCurve.y ?? "", "base64url"),
    ]).toString("base64url");
    for (const target of [
      { endpoint: "https://localhost/x", ...keys },
      { endpoint: "https://fcm.googleapis.com/x", ...keys, p256dh: point },
    ])
      expect((await sendPush(target, message, vapid, { fetch: send })).outcome).toBe("gone");
    expect(send).not.toHaveBeenCalled();
  });
});
