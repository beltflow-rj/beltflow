import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";

import { fromThisSite } from "@/lib/http/same-origin";

const HOST = "beltflowjj.com.br";
const post = (headers: Record<string, string>) =>
  fromThisSite(
    new NextRequest(`https://${HOST}/auth/sign-out`, {
      method: "POST",
      headers: { host: HOST, ...headers },
    }),
  );

// A loja de camisas fica em loja.beltflowjj.com.br. Para o navegador, ela e o app são "o mesmo site": o
// SameSite=Lax manda os cookies do app nos pedidos dela, e quem barra é esta conferência.
describe("fromThisSite com a loja no mesmo domínio", () => {
  it("o pedido do próprio app passa", () => {
    expect(post({ origin: `https://${HOST}` })).toBe(true);
    expect(post({ "sec-fetch-site": "same-origin" })).toBe(true);
  });

  it("o pedido da loja, ou de qualquer subdomínio, é recusado", () => {
    expect(post({ origin: `https://loja.${HOST}` })).toBe(false);
    expect(post({ origin: `https://www.${HOST}` })).toBe(false);
    expect(post({ "sec-fetch-site": "same-site" })).toBe(false);
  });
});
