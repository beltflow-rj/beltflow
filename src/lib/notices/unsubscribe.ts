import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";

// O link "Parar de receber" do e-mail: funciona sem login, porque leva a academia e a conta assinadas pelo servidor. Não
// vence: o e-mail antigo também tem de conseguir desligar. Só desliga; nada se lê com ele.

const DOMAIN = "notice-emails-off:";
const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const TOKEN = new RegExp(`^(${UUID})\\.(${UUID})\\.([A-Za-z0-9_-]{43})$`);

const signature = (text: string, secret: string) =>
  createHmac("sha256", secret)
    .update(DOMAIN + text, "utf8")
    .digest();

export function unsubscribeToken(academyId: string, userId: string, secret: string): string {
  const text = `${academyId}.${userId}`;
  return `${text}.${signature(text, secret).toString("base64url")}`;
}

export function readUnsubscribeToken(
  token: string | null,
  secret: string,
): { academyId: string; userId: string } | null {
  const [, academyId, userId, sent] = TOKEN.exec(token ?? "") ?? [];
  if (!academyId || !userId || !sent) return null;
  const expected = signature(`${academyId}.${userId}`, secret);
  const received = Buffer.from(sent, "base64url");
  return received.length === expected.length && timingSafeEqual(received, expected)
    ? { academyId, userId }
    : null;
}

/** O segredo do link, ou null se faltar ou for curto. */
export function linkSecret(): string | null {
  const secret = process.env.NOTICE_LINK_SECRET?.trim();
  return secret && secret.length >= 32 ? secret : null;
}
