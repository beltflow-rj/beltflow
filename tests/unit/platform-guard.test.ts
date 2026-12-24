import { readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Revisão antes do piloto: as páginas da Plataforma são só da equipe BeltFlow. Para quem não é, a
// página não existe. A falha ao conferir quem é vai para a tela de erro, com "Tentar de novo": antes,
// três delas diziam "Página não encontrada" à própria equipe. As páginas vêm da pasta, então uma
// página nova entra aqui sozinha.

type Result = { data: unknown; error: { message: string } | null };

const mocks = vi.hoisted(() => {
  Object.assign(process.env, {
    NEXT_PUBLIC_SITE_URL: "http://localhost:3000",
    NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:55321",
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_teste_unitario_000000000",
  });
  return {
    admin: { data: null, error: null } as { data: unknown; error: { message: string } | null },
    /** Tudo o que a página leu além de quem está conectado. */
    reads: [] as string[],
  };
});

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/supabase/server", () => {
  const profile = { data: { full_name: "Equipe BeltFlow" }, error: null };
  return {
    createClient: async () => ({
      auth: {
        getClaims: async () => ({
          data: { claims: { sub: "11111111-0000-4000-8000-000000000001", email: "" } },
          error: null,
        }),
      },
      rpc: async (name: string) => {
        if (name === "is_platform_admin") return mocks.admin;
        mocks.reads.push(name);
        return { data: null, error: { message: "não era para ler" } };
      },
      from: (table: string) => {
        if (table !== "profiles") mocks.reads.push(table);
        return { select: () => ({ eq: () => ({ maybeSingle: async () => profile }) }) };
      },
    }),
  };
});

// A primeira abertura de cada página a compila: com a máquina ocupada, passava dos 5 segundos.
vi.setConfig({ testTimeout: 60_000 });

const PLATFORM = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../src/app/platform",
);
const PAGES = readdirSync(PLATFORM, { recursive: true, encoding: "utf8" })
  .map((file) => file.replaceAll("\\", "/"))
  .filter((file) => path.posix.basename(file) === "page.tsx")
  .map((file) => ({ file, route: path.posix.join("/platform", path.posix.dirname(file)) }));

/** Abre a página pela pasta dela; os trechos dinâmicos ([slug], [championshipId]) vêm do caminho. */
async function open({ file, route }: (typeof PAGES)[number]): Promise<unknown> {
  const { default: page } = (await import(path.join(PLATFORM, file))) as {
    default: (props: unknown) => Promise<unknown>;
  };
  const params = Object.fromEntries(
    [...route.matchAll(/\[(\w+)\]/g)].map(([, name = ""]) => [
      name,
      name.endsWith("Id") ? "22222222-0000-4000-8000-000000000001" : "academia-demo",
    ]),
  );
  return page({ params: Promise.resolve(params), searchParams: Promise.resolve({}) });
}

beforeEach(() => {
  mocks.admin = { data: true, error: null };
  mocks.reads = [];
});

describe("as páginas da Plataforma", () => {
  it("a pasta foi lida", () => {
    expect(PAGES.map((p) => p.route)).toEqual(
      expect.arrayContaining(["/platform", "/platform/academies/[slug]/subscription"]),
    );
  });

  it.each(PAGES)("$route: falha ao conferir quem é vai para a tela de erro", async (page) => {
    mocks.admin = { data: null, error: { message: "canceling statement due to timeout" } };
    await expect(open(page)).rejects.toThrow("Falha ao conferir o acesso à plataforma.");
    expect(mocks.reads).toEqual([]);
  });

  it.each(PAGES)("$route: para quem não é da equipe, não existe, e nada é lido", async (page) => {
    mocks.admin = { data: false, error: null } satisfies Result;
    await expect(open(page)).rejects.toMatchObject({ digest: "NEXT_HTTP_ERROR_FALLBACK;404" });
    expect(mocks.reads).toEqual([]);
  });
});
