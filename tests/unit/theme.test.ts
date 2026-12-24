import { beforeEach, describe, expect, it, vi } from "vitest";

import { PATHNAME_HEADER } from "@/lib/request-path";
import { isPublicSitePath, parseTheme, THEME_COOKIE, THEMES } from "@/lib/theme";

// Sprint 13: a versão visual vem do cookie do aparelho. Valor estranho nunca quebra a página, e o site
// público não lê cookie nenhum.

const state = vi.hoisted(() => ({
  pathname: "/app" as string | null,
  cookie: undefined as string | undefined,
  readCookies: 0,
  set: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("react", async (original) => ({
  ...(await original<typeof import("react")>()),
  cache: <T>(fn: T) => fn,
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({
  headers: async () => ({
    get: (name: string) => (name === PATHNAME_HEADER ? state.pathname : null),
  }),
  cookies: async () => {
    state.readCookies += 1;
    return {
      get: (name: string) =>
        name === THEME_COOKIE && state.cookie !== undefined ? { value: state.cookie } : undefined,
      set: state.set,
    };
  },
}));
vi.mock("@/lib/auth/session", () => ({ requireUser: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
const env = vi.hoisted(() => ({ NEXT_PUBLIC_SITE_URL: "http://localhost:3000" }));
vi.mock("@/lib/env", () => ({ publicEnv: env }));

import { setThemeAction } from "@/features/account/actions";
import { currentTheme } from "@/lib/theme-server";

beforeEach(() => {
  Object.assign(state, { pathname: "/app", cookie: undefined, readCookies: 0 });
  state.set.mockClear();
  env.NEXT_PUBLIC_SITE_URL = "http://localhost:3000";
});

const STRANGE = [
  "",
  "Light",
  "claro",
  "dark;x",
  '"><script>',
  "constructor",
  undefined,
  null,
  1,
  {},
];

describe("versão visual", () => {
  it("quem nunca escolheu vê o Claro", async () => {
    expect(await currentTheme()).toBe("light");
  });

  it.each(THEMES)("a escolha %s vale", async (theme) => {
    state.cookie = theme;
    expect(await currentTheme()).toBe(theme);
  });

  it("valor estranho no cookie cai no Claro", async () => {
    for (const value of STRANGE) {
      expect(parseTheme(value)).toBeNull();
      if (typeof value !== "string") continue;
      state.cookie = value;
      expect(await currentTheme()).toBe("light");
    }
  });

  it("o site público fica no Claro e não lê cookie", async () => {
    state.cookie = "dark";
    for (const pathname of ["/a/demo", "/a/demo/obrigado", "/a"]) {
      state.pathname = pathname;
      expect(await currentTheme()).toBe("light");
    }
    expect(state.readCookies).toBe(0);
    for (const pathname of ["/app/a/x", "/account", "/auth", null]) {
      expect(isPublicSitePath(pathname)).toBe(false);
    }
  });
});

describe("guardar a escolha", () => {
  it("grava só uma das três, no cookie fechado aos programas da página", async () => {
    expect(await setThemeAction("blue")).toBe(true);
    expect(state.set).toHaveBeenCalledExactlyOnceWith(THEME_COOKIE, "blue", {
      path: "/",
      maxAge: 31_536_000,
      httpOnly: true,
      sameSite: "lax",
      secure: false,
    });
  });

  it("na produção, o cookie só viaja por conexão segura", async () => {
    env.NEXT_PUBLIC_SITE_URL = "https://app.exemplo.test";
    await setThemeAction("dark");
    expect(state.set.mock.calls[0]?.[2]).toMatchObject({ secure: true });
  });

  it("valor estranho não grava nada", async () => {
    for (const value of STRANGE) expect(await setThemeAction(value)).toBe(false);
    expect(state.set).not.toHaveBeenCalled();
  });
});
