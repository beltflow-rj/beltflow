import sharp from "sharp";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { AcademyRole } from "@/lib/permissions/roles";

// Sprint 20a — quem prepara e quem aprova a aparência do aplicativo, e o que acontece com os arquivos.

const state = vi.hoisted(() => {
  Object.assign(process.env, {
    NEXT_PUBLIC_SITE_URL: "http://localhost:3000",
    NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:55321",
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_teste_unitario_000000000",
  });
  return {
    admin: true,
    role: "owner" as string,
    app: null as unknown,
    rpcs: [] as [string, unknown][],
    rpcError: null as { message: string } | null,
    files: new Map<string, Buffer>(),
    uploadFails: "",
  };
});
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/auth/session", () => ({
  requireUser: async () => ({ id: "u" }),
  checkPlatformAdmin: async () => state.admin,
}));
vi.mock("@/lib/data/academies", () => ({
  requireAcademy: async () => ({
    academy: { id: "academia", slug: "time-a" },
    membership: { role: state.role },
  }),
}));
vi.mock("@/lib/data/app-look", () => ({ getPlatformAcademyApp: async () => state.app }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    rpc: async (name: string, args: unknown) => {
      state.rpcs.push([name, args]);
      return { data: null, error: state.rpcError };
    },
    storage: {
      from: () => ({
        upload: async (path: string, bytes: Buffer) => {
          if (state.uploadFails && path.endsWith(state.uploadFails))
            return { error: { message: "x" } };
          state.files.set(path, bytes);
          return { error: null };
        },
        remove: async (paths: string[]) => ({
          data: paths.filter((path) => state.files.delete(path)),
          error: null,
        }),
        list: async (folder: string) => ({
          data: [
            ...new Set(
              [...state.files.keys()].map((path) => path.slice(folder.length + 1).split("/")[0]),
            ),
          ].map((name) => ({ name })),
        }),
        download: async (path: string) => {
          const bytes = state.files.get(path);
          return bytes
            ? { data: new Blob([new Uint8Array(bytes)]), error: null }
            : { data: null, error: { message: "x" } };
        },
      }),
    },
  }),
}));

const {
  approveAppLookAction,
  platformSaveAppLookAction,
  platformSubmitAppLookAction,
  platformWithdrawAppLookAction,
} = await import("@/features/app-look/actions");

const IDLE = { status: "idle" } as const;
const ACADEMY = { id: "academia", name: "Time A", slug: "time-a" };
const png = await sharp({ create: { width: 300, height: 300, channels: 3, background: "#ff0000" } })
  .png()
  .toBuffer();
const form = (fields: Record<string, string>, icon?: Buffer) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  if (icon) data.set("icon", new File([new Uint8Array(icon)], "logo.png", { type: "image/png" }));
  return data;
};
const FIELDS = { shortName: "Time A", appName: "Time A Jiu-Jitsu", color: "#1b3a6b" };
const sets = () => [...new Set([...state.files.keys()].map((path) => path.split("/")[1]))];
const save = (data: FormData) => platformSaveAppLookAction("time-a", IDLE, data);

beforeEach(() => {
  Object.assign(state, { admin: true, role: "owner", rpcs: [], rpcError: null, uploadFails: "" });
  state.app = { academy: ACADEMY, open: null, published: null };
  state.files.clear();
});

describe("preparar (equipe BeltFlow)", () => {
  it("quem não é da equipe BeltFlow não prepara, não manda e não tira do ar", async () => {
    state.admin = false;
    for (const run of [
      save(form(FIELDS, png)),
      platformSubmitAppLookAction("time-a", IDLE, form({})),
      platformWithdrawAppLookAction("time-a", IDLE, form({})),
    ])
      expect((await run).status).toBe("error");
    expect(state.rpcs).toEqual([]);
    expect(state.files.size).toBe(0);
  });

  it("grava os cinco arquivos numa pasta nova da academia e manda a pasta ao banco", async () => {
    expect(await save(form(FIELDS, png))).toMatchObject({ status: "success" });
    expect([...state.files.keys()].map((path) => path.split("/")[2]).sort()).toEqual([
      "192.png",
      "512.png",
      "apple-180.png",
      "maskable-512.png",
      "source.png",
    ]);
    expect(state.rpcs).toEqual([
      [
        "platform_save_academy_app_look",
        {
          p_slug: "time-a",
          p_short_name: "Time A",
          p_app_name: "Time A Jiu-Jitsu",
          p_color: "#1b3a6b",
          p_icon_set: sets()[0],
        },
      ],
    ]);
  });

  it("a cor nova refaz os ícones do mesmo logo; o ícone publicado fica, e o que ninguém usa sai", async () => {
    await save(form(FIELDS, png));
    const [draft] = sets();
    state.files.set("academia/publicado/192.png", png);
    state.app = {
      academy: ACADEMY,
      open: { iconSet: draft, color: "#1b3a6b" },
      published: { iconSet: "publicado", color: "#000000" },
    };
    expect(await save(form({ ...FIELDS, color: "#00AA00" }))).toMatchObject({ status: "success" });
    expect(sets()).toHaveLength(2);
    expect(sets()).toContain("publicado");
    expect(sets()).not.toContain(draft);
  });

  it("nada mudou no ícone: nenhum arquivo novo", async () => {
    state.app = { academy: ACADEMY, open: { iconSet: "atual", color: "#1b3a6b" }, published: null };
    await save(form(FIELDS));
    expect(state.files.size).toBe(0);
    expect(state.rpcs[0]![1]).toMatchObject({ p_icon_set: "atual" });
  });

  it("falhou no meio, não sobra arquivo", async () => {
    state.uploadFails = "/512.png";
    expect(await save(form(FIELDS, png))).toMatchObject({ status: "error" });
    expect(state.files.size).toBe(0);
    expect(state.rpcs).toEqual([]);
    state.uploadFails = "";
    state.rpcError = { message: "app_look_short_name" };
    expect((await save(form(FIELDS, png))).message).toContain("2 a 12 letras");
    expect(state.files.size).toBe(0);
  });

  it("campo errado volta com o que foi digitado", async () => {
    const result = await save(form({ ...FIELDS, shortName: "Treze letras!" }));
    expect(result.fieldErrors?.shortName).toHaveLength(1);
    expect(result.values?.shortName).toBe("Treze letras!");
    expect((await save(form(FIELDS, Buffer.from("<svg/>")))).fieldErrors?.icon).toHaveLength(1);
  });
});

describe("tirar do ar (equipe BeltFlow)", () => {
  const files = (set: string) => state.files.set(`academia/${set}/192.png`, png);
  const withdraw = () => platformWithdrawAppLookAction("time-a", IDLE, form({}));

  it("apaga os arquivos do ícone, e deixa o da versão em preparo", async () => {
    files("publicado");
    files("esquecido");
    state.app = { academy: ACADEMY, open: null, published: { iconSet: "publicado" } };
    expect(await withdraw()).toMatchObject({ status: "success" });
    expect(state.rpcs).toEqual([["platform_withdraw_academy_app_look", { p_slug: "time-a" }]]);
    expect(sets()).toEqual([]);

    files("publicado");
    files("em-preparo");
    state.app = {
      academy: ACADEMY,
      open: { iconSet: "em-preparo" },
      published: { iconSet: "publicado" },
    };
    await withdraw();
    expect(sets()).toEqual(["em-preparo"]);
  });

  it("recusado pelo banco, o ícone no ar fica", async () => {
    files("publicado");
    state.app = { academy: ACADEMY, open: null, published: { iconSet: "publicado" } };
    state.rpcError = { message: "platform_status_transition_invalid" };
    expect((await withdraw()).status).toBe("error");
    expect(sets()).toEqual(["publicado"]);
  });
});

describe("aprovar (dono)", () => {
  const seen = {
    lookId: "e0000000-0000-4000-8000-000000000001",
    seenAt: "2026-12-26T10:00:00.123456+00:00",
  };
  it.each(["admin", "instructor", "financial"] satisfies AcademyRole[])(
    "%s não aprova",
    async (role) => {
      state.role = role;
      expect((await approveAppLookAction("time-a", IDLE, form(seen))).status).toBe("error");
      expect(state.rpcs).toEqual([]);
    },
  );
  it("o dono aprova a versão que viu, e a academia vem da URL, nunca do formulário", async () => {
    await approveAppLookAction("time-a", IDLE, form({ ...seen, p_academy_id: "outra" }));
    expect(state.rpcs).toEqual([
      [
        "approve_academy_app_look",
        { p_academy_id: "academia", p_look_id: seen.lookId, p_seen_at: seen.seenAt },
      ],
    ]);
  });
  it("sem a versão, manda recarregar", async () => {
    expect((await approveAppLookAction("time-a", IDLE, form({}))).message).toContain("Recarregue");
  });
});
