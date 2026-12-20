import { createHmac } from "node:crypto";

import { describe, expect, it, vi } from "vitest";

// Sprint 07b, seção 4.3 (item 3): o IP do formulário só serve ao limite de tentativas, vai ao
// banco só como HMAC, e o IPv6 conta pelo prefixo /64 (e, num segundo limite, pelo /48). Na Vercel
// valem os cabeçalhos que ela sobrescreve (x-real-ip, x-forwarded-for); fora, um IP fixo só em
// desenvolvimento e testes (ou com LEAD_ALLOW_FIXED_IP=1); senão, nenhum IP confiável.

vi.mock("server-only", () => ({}));

const {
  clientIp,
  FIXED_LOCAL_IP,
  fixedIpAllowed,
  hashIpKey,
  leadIpSecret,
  rateLimitKey,
  UNKNOWN_IP,
  wideRateLimitKey,
} = await import("@/lib/public/client-ip");

type Env = Record<string, string | undefined>;
const env_ = (values: Env) => values as unknown as NodeJS.ProcessEnv;
const headers = (values: Record<string, string>) => new Headers(values);

describe("clientIp", () => {
  it("fora da Vercel, em desenvolvimento e testes: sempre o IP fixo", () => {
    const h = headers({ "x-forwarded-for": "203.0.113.1", "x-real-ip": "203.0.113.2" });
    expect(clientIp(h, env_({}))).toBe(FIXED_LOCAL_IP);
    expect(clientIp(h, env_({ VERCEL: "0", NODE_ENV: "development" }))).toBe(FIXED_LOCAL_IP);
    expect(clientIp(h, env_({ NODE_ENV: "test" }))).toBe(FIXED_LOCAL_IP);
  });

  it("fora da Vercel, em produção: nenhum IP confiável, a não ser com LEAD_ALLOW_FIXED_IP=1", () => {
    const h = headers({ "x-forwarded-for": "203.0.113.1", "x-real-ip": "203.0.113.2" });
    expect(clientIp(h, env_({ NODE_ENV: "production" }))).toBeNull();
    expect(clientIp(h, env_({ NODE_ENV: "production", LEAD_ALLOW_FIXED_IP: "true" }))).toBeNull();
    expect(clientIp(h, env_({ NODE_ENV: "production", LEAD_ALLOW_FIXED_IP: "1" }))).toBe(
      FIXED_LOCAL_IP,
    );
    expect(fixedIpAllowed(env_({ NODE_ENV: "production" }))).toBe(false);
  });

  it("na Vercel: x-real-ip, depois o primeiro do x-forwarded-for; nunca o x-vercel-forwarded-for", () => {
    const env = env_({ VERCEL: "1", NODE_ENV: "production" });
    expect(
      clientIp(
        headers({ "x-vercel-forwarded-for": "198.51.100.1", "x-real-ip": "198.51.100.2" }),
        env,
      ),
    ).toBe("198.51.100.2");
    expect(clientIp(headers({ "x-forwarded-for": "198.51.100.3, 10.0.0.1" }), env)).toBe(
      "198.51.100.3",
    );
    expect(clientIp(headers({ "x-vercel-forwarded-for": "198.51.100.1" }), env)).toBeNull();
    expect(clientIp(headers({}), env)).toBeNull();
  });
});

describe("rateLimitKey", () => {
  it.each([
    ["203.0.113.7", "203.0.113.7"],
    ["2001:db8:1:2:aaaa:bbbb:cccc:dddd", "2001:db8:1:2::/64"],
    ["2001:DB8:1:2::1", "2001:db8:1:2::/64"],
    ["2001:db8::1", "2001:db8:0:0::/64"],
    ["::1", "0:0:0:0::/64"],
    ["[2001:db8:1:2::9]", "2001:db8:1:2::/64"],
    ["fe80::1%eth0", "fe80:0:0:0::/64"],
    ["::ffff:203.0.113.7", "203.0.113.7"],
    ["::ffff:cb00:7107", "203.0.113.7"],
    ["64:ff9b::203.0.113.7", "64:ff9b:0:0::/64"],
    ["127.0.0.1", "127.0.0.1"],
    ["não é ip", UNKNOWN_IP],
    ["999.1.1.1", UNKNOWN_IP],
    ["2001:db8:::1", UNKNOWN_IP],
    ["", UNKNOWN_IP],
  ])("%s → %s", (ip, key) => {
    expect(rateLimitKey(ip)).toBe(key);
  });

  it("dois aparelhos na mesma rede IPv6 /64 contam juntos; /64 diferentes, não", () => {
    expect(rateLimitKey("2001:db8:1:2::a")).toBe(rateLimitKey("2001:db8:1:2:ffff::b"));
    expect(rateLimitKey("2001:db8:1:2::a")).not.toBe(rateLimitKey("2001:db8:1:3::a"));
  });
});

describe("wideRateLimitKey (/48 do IPv6)", () => {
  it.each([
    ["2001:db8:1:2:aaaa:bbbb:cccc:dddd", "2001:db8:1::/48"],
    ["2001:DB8:1:ffff::1", "2001:db8:1::/48"],
    ["[2001:db8:abcd:2::9]", "2001:db8:abcd::/48"],
    ["203.0.113.7", null],
    ["::ffff:203.0.113.7", null],
    ["127.0.0.1", null],
    ["não é ip", null],
  ])("%s → %s", (ip, key) => {
    expect(wideRateLimitKey(ip)).toBe(key);
  });

  it("/64 diferentes do mesmo /48 contam juntos no limite largo", () => {
    expect(wideRateLimitKey("2001:db8:1:2::a")).toBe(wideRateLimitKey("2001:db8:1:9999::b"));
    expect(rateLimitKey("2001:db8:1:2::a")).not.toBe(rateLimitKey("2001:db8:1:9999::b"));
    expect(wideRateLimitKey("2001:db8:1:2::a")).not.toBe(wideRateLimitKey("2001:db8:2:2::a"));
  });
});

describe("HMAC do IP", () => {
  const secret = "s".repeat(32);

  it("HMAC-SHA256 em hex, nunca o IP em claro", () => {
    const hash = hashIpKey("203.0.113.7", secret);
    expect(hash).toBe(createHmac("sha256", secret).update("203.0.113.7").digest("hex"));
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).not.toContain("203");
    expect(hashIpKey("203.0.113.7", "t".repeat(32))).not.toBe(hash);
  });

  it("o segredo precisa existir e ter pelo menos 32 caracteres", () => {
    expect(leadIpSecret(env_({}))).toBeNull();
    expect(leadIpSecret(env_({ LEAD_IP_HMAC_SECRET: "curto" }))).toBeNull();
    expect(leadIpSecret(env_({ LEAD_IP_HMAC_SECRET: secret }))).toBe(secret);
  });
});
