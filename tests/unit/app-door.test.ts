import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Sprint 20a — /portal/<slug>/abrir: para onde o ícone da academia leva cada um.

const state = vi.hoisted(() => {
  Object.assign(process.env, {
    NEXT_PUBLIC_SITE_URL: "http://localhost:3000",
    NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:55321",
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_teste_unitario_000000000",
  });
  return {
    ...{ team: [] as string[], students: [] as string[], pending: [] as string[], asked: "" },
    /** O que a public_app diz: null é academia que não existe ou está suspensa. */
    name: null as string | null,
  };
});
vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh() {} }),
  usePathname: () => "/",
  redirect: (path: string) => {
    throw new Error(`redirect ${path}`);
  },
}));
vi.mock("@/lib/auth/session", () => ({
  requireUser: async (path: string) => {
    state.asked = path;
    return { id: "u", email: "tia@exemplo.test", fullName: "" };
  },
}));
vi.mock("@/lib/public/app", () => ({
  getPublicApp: async () => (state.name ? { slug: "time-a", academyName: state.name } : null),
}));
vi.mock("@/lib/data/academies", () => ({
  getMyAcademies: async () => state.team.map((slug) => ({ slug, name: slug, role: "instructor" })),
}));
vi.mock("@/lib/auth/portal", () => ({
  getPortalAccount: async () => ({
    contexts: state.students.map((academySlug) => ({ academySlug })),
    pendingAcademies: state.pending.map((slug) => ({ slug, name: slug })),
  }),
}));
const { default: Door } = await import("@/app/portal/(door)/[academySlug]/abrir/page");
const open = () =>
  Door({
    params: Promise.resolve({ academySlug: "time-a" }),
    searchParams: Promise.resolve({}),
  }).then(
    () => "escolher",
    (error: Error) => error.message,
  );

beforeEach(() =>
  Object.assign(state, { team: [], students: [], pending: [], asked: "", name: null }),
);

describe("a porta do aplicativo", () => {
  it.each([
    ["equipe", ["time-a"], [], [], "redirect /app/time-a"],
    ["aluno ou responsável", [], ["time-a"], [], "redirect /portal/time-a"],
    ["os dois", ["time-a"], ["time-a"], [], "escolher"],
    ["vínculo à espera", [], [], ["time-a"], "redirect /portal"],
    ["de outra academia", ["time-b"], ["time-c"], [], "redirect /app"],
    ["equipe aqui, aluno em outra", ["time-a"], ["time-b"], [], "redirect /app/time-a"],
    ["ninguém", [], [], [], "redirect /app"],
  ])("%s", async (_who, team, students, pending, expected) => {
    Object.assign(state, { team, students, pending });
    expect(await open()).toBe(expected);
    expect(state.asked).toBe("/portal/time-a/abrir");
  });

  it("conta de outra academia: diz de quem é o ícone, só com o nome público, e oferece Sair e Continuar", async () => {
    Object.assign(state, { team: ["time-b"], students: ["time-c"], name: "Academia Vizinha" });
    const html = renderToStaticMarkup(
      await Door({
        params: Promise.resolve({ academySlug: "time-a" }),
        searchParams: Promise.resolve({}),
      }),
    );
    const text = html
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .replace(/ ([.,])/g, "$1");
    expect(text).toContain("Esta conta não é da Academia Vizinha");
    expect(text).toContain(
      "Você está na conta tia@exemplo.test Para entrar na Academia Vizinha, toque em Sair",
    );
    expect(html).toMatch(/<form [^>]*action="\/auth\/sign-out"/);
    expect(html).toContain('name="next" value="/portal/time-a/abrir"');
    expect(html).toMatch(/<a [^>]*href="\/app"[^>]*>Continuar nesta conta<\/a>/);
    // Nem o endereço das outras academias, nem outra coisa desta.
    expect(html).not.toMatch(/time-b|time-c/);
  });

  it("vínculo à espera continua indo para o portal, que explica", async () => {
    Object.assign(state, { pending: ["time-a"], name: "Academia Vizinha" });
    expect(await open()).toBe("redirect /portal");
  });
});
