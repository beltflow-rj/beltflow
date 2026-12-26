import { describe, expect, it, vi } from "vitest";

import { endOtherSession, sessionBefore } from "@/lib/auth/previous-session";

// Sprint 20b: entrar com outra conta sem "Sair" encerra a sessão anterior, e com ela os avisos deste aparelho.

const token = (sub: string) => `x.${Buffer.from(JSON.stringify({ sub })).toString("base64url")}.y`;
function client(...sessions: (string | null | Error | "never")[]) {
  const signOut = vi.fn(async () => ({ data: null, error: null }));
  const getSession = async () => {
    const next = sessions.shift() ?? null;
    if (next instanceof Error) throw next;
    if (next === "never") return new Promise(() => {});
    return { data: { session: next ? { access_token: token(next) } : null } };
  };
  type Client = Parameters<typeof sessionBefore>[0];
  return { signOut, fake: { auth: { getSession, admin: { signOut } } } as unknown as Client };
}
async function enter(...sessions: Parameters<typeof client>) {
  const { fake, signOut } = client(...sessions);
  await endOtherSession(fake, await sessionBefore(fake));
  return signOut;
}

describe("a sessão que estava no navegador", () => {
  it("de outra conta: encerra só ela, com o token dela", async () => {
    const signOut = await enter("mae", "professor");
    expect(signOut.mock.calls).toEqual([[token("mae"), "local"]]);
  });

  it.each([
    ["da mesma conta", ["mae", "mae"]],
    ["nenhuma", [null, "professor"]],
    ["a nova não entrou", ["mae", null]],
    ["não deu para ler", [new Error("x"), "professor"]],
  ] as const)("%s: não encerra nada", async (_, sessions) => {
    expect(await enter(...sessions)).not.toHaveBeenCalled();
  });

  it("servidor parado: entrar não fica esperando", async () => {
    const started = Date.now();
    expect(await enter("never", "professor")).not.toHaveBeenCalled();
    expect(Date.now() - started).toBeLessThan(4000);
  });
});
