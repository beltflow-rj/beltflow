import sharp from "sharp";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Sprint 07b — as ações do site (src/features/site/actions.ts) e o logo (src/features/site/logo.ts):
// - publicar e despublicar só o dono; turma no site dono e admin; a academia vem da URL;
// - o conteúdo e o logo só a equipe BeltFlow (D-S7-6);
// - o logo: tipo pelos bytes (PNG ou JPEG; sem SVG), até 1 MB, regravado sem metadados; trocar
//   apaga o anterior; falha da RPC apaga o recém-enviado.

const ACADEMY = {
  id: "11111111-0000-4000-8000-000000000001",
  name: "Academia A",
  slug: "academia-a",
};
const OTHER_ACADEMY_ID = "11111111-0000-4000-8000-0000000000bb";
const CLASS = "88888888-0000-4000-8000-000000000001";
const OLD_LOGO = `${ACADEMY.id}/logo-99999999-0000-4000-8000-000000000001.png`;

const mocks = vi.hoisted(() => {
  Object.assign(process.env, {
    NEXT_PUBLIC_SITE_URL: "http://localhost:3000",
    NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:55321",
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_teste_unitario_000000000",
  });
  return {
    role: "owner" as string,
    platformAdmin: true,
    rpc: vi.fn(),
    rpcResult: { data: null as unknown, error: null as { message: string } | null },
    uploads: [] as { path: string; bytes: Buffer; options: Record<string, unknown> }[],
    removed: [] as string[],
    revalidated: [] as string[],
    site: null as null | { logoPath: string | null },
  };
});

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: (p: string) => mocks.revalidated.push(p) }));
vi.mock("@/lib/data/academies", () => ({
  requireAcademy: async (slug: string) => {
    if (slug !== ACADEMY.slug) throw new Error("NEXT_NOT_FOUND");
    return { academy: ACADEMY, membership: { id: "m", role: mocks.role, permissions: [] } };
  },
}));
vi.mock("@/lib/auth/session", () => ({
  requireUser: async () => ({ id: "u" }),
  checkPlatformAdmin: async () => mocks.platformAdmin,
}));
vi.mock("@/lib/data/site", () => ({
  getPlatformAcademySite: async (slug: string) =>
    slug === ACADEMY.slug ? { academy: ACADEMY, site: mocks.site } : null,
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    rpc: async (name: string, args: unknown) => {
      mocks.rpc(name, args);
      return mocks.rpcResult;
    },
    storage: {
      from: (bucket: string) => ({
        upload: async (path: string, bytes: Buffer, options: Record<string, unknown>) => {
          expect(bucket).toBe("site-assets");
          mocks.uploads.push({ path, bytes, options });
          return { data: { path }, error: null };
        },
        remove: async (paths: string[]) => {
          mocks.removed.push(...paths);
          return { data: paths.map((name) => ({ name })), error: null };
        },
      }),
    },
  }),
}));

const actions = await import("@/features/site/actions");
const { prepareSiteLogo } = await import("@/features/site/logo");
const { translateDbError } = await import("@/lib/errors");
const { SITE_PRIVACY_VERSION } = await import("@/components/site/legal");

const idle = { status: "idle" as const };
const forbidden = translateDbError({ message: "forbidden" });

function form(fields: Record<string, string | File>): FormData {
  const data = new FormData();
  data.set("academy_id", OTHER_ACADEMY_ID);
  for (const [k, v] of Object.entries(fields)) data.set(k, v);
  return data;
}

async function png(width = 40, height = 20): Promise<Buffer> {
  return sharp({
    create: { width, height, channels: 4, background: { r: 0, g: 80, b: 200, alpha: 0.5 } },
  })
    .png()
    .toBuffer();
}

async function jpegWithExif(): Promise<Buffer> {
  return sharp({ create: { width: 30, height: 30, channels: 3, background: "#ff8800" } })
    .jpeg()
    .withMetadata({ exif: { IFD0: { Copyright: "segredo-exif", Artist: "Fulano" } } })
    .toBuffer();
}

const content = {
  headline: "Jiu-jítsu para toda a família",
  about: "Academia fictícia.",
  addressLine: "Rua Fictícia, 100",
  whatsapp: "+55 (21) 99999-0000",
  instagram: "@academia.ficticia",
  contactEmail: "Contato@Beltflow.test",
};

beforeEach(() => {
  mocks.role = "owner";
  mocks.platformAdmin = true;
  mocks.rpc.mockReset();
  mocks.rpcResult = { data: null, error: null };
  mocks.uploads = [];
  mocks.removed = [];
  mocks.revalidated = [];
  mocks.site = { logoPath: OLD_LOGO };
});

describe("setSitePublishedAction", () => {
  it("o dono publica e despublica a academia da URL", async () => {
    expect((await actions.setSitePublishedAction(ACADEMY.slug, true, idle, form({}))).status).toBe(
      "success",
    );
    await actions.setSitePublishedAction(ACADEMY.slug, false, idle, form({}));
    expect(mocks.rpc.mock.calls).toEqual([
      ["set_site_published", { p_academy_id: ACADEMY.id, p_published: true }],
      ["set_site_published", { p_academy_id: ACADEMY.id, p_published: false }],
    ]);
    expect(mocks.revalidated).toContain(`/app/${ACADEMY.slug}/settings/site`);
  });

  it.each(["admin", "instructor", "financial"])("%s não publica", async (role) => {
    mocks.role = role;
    expect((await actions.setSitePublishedAction(ACADEMY.slug, true, idle, form({}))).message).toBe(
      forbidden,
    );
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("site sem conteúdo: a mensagem traduzida", async () => {
    mocks.rpcResult = { data: null, error: { message: "site_not_configured" } };
    const state = await actions.setSitePublishedAction(ACADEMY.slug, true, idle, form({}));
    expect(state.message).toBe(translateDbError({ message: "site_not_configured" }));
  });
});

describe("setClassShowOnSiteAction", () => {
  it.each(["owner", "admin"])("%s liga a turma no site", async (role) => {
    mocks.role = role;
    const state = await actions.setClassShowOnSiteAction(ACADEMY.slug, CLASS, true, idle, form({}));
    expect(state.status).toBe("success");
    expect(mocks.rpc).toHaveBeenCalledWith("set_class_show_on_site", {
      p_class_id: CLASS,
      p_show: true,
    });
  });

  it("professor e financeiro não; id inválido não vai ao banco", async () => {
    mocks.role = "instructor";
    expect(
      (await actions.setClassShowOnSiteAction(ACADEMY.slug, CLASS, true, idle, form({}))).message,
    ).toBe(forbidden);
    mocks.role = "owner";
    expect(
      (await actions.setClassShowOnSiteAction(ACADEMY.slug, "x", true, idle, form({}))).status,
    ).toBe("error");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});

describe("platformSaveAcademySiteAction", () => {
  it("só a equipe BeltFlow", async () => {
    mocks.platformAdmin = false;
    const state = await actions.platformSaveAcademySiteAction(ACADEMY.slug, idle, form(content));
    expect(state.message).toBe(forbidden);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("sem logo novo: normaliza os contatos e mantém o logo atual", async () => {
    const state = await actions.platformSaveAcademySiteAction(ACADEMY.slug, idle, form(content));
    expect(state.status).toBe("success");
    expect(mocks.rpc).toHaveBeenCalledWith("platform_save_academy_site", {
      p_slug: ACADEMY.slug,
      p_headline: content.headline,
      p_about: content.about,
      p_address_line: content.addressLine,
      p_whatsapp: "5521999990000",
      p_instagram: "academia.ficticia",
      p_contact_email: "contato@beltflow.test",
      p_logo_path: OLD_LOGO,
      p_privacy_text_version: SITE_PRIVACY_VERSION,
    });
    expect(mocks.uploads).toHaveLength(0);
    expect(mocks.removed).toHaveLength(0);
  });

  it("logo novo: regravado, enviado com nome novo na pasta da academia, e o antigo apagado", async () => {
    mocks.rpcResult = { data: OLD_LOGO, error: null };
    const file = new File([new Uint8Array(await png())], "logo.png", { type: "image/png" });
    const state = await actions.platformSaveAcademySiteAction(
      ACADEMY.slug,
      idle,
      form({ ...content, logo: file }),
    );
    expect(state.status).toBe("success");
    expect(mocks.uploads).toHaveLength(1);
    const [upload] = mocks.uploads;
    expect(upload!.path).toMatch(new RegExp(`^${ACADEMY.id}/logo-[0-9a-f-]{36}\\.png$`));
    expect(upload!.options).toMatchObject({ contentType: "image/png", upsert: false });
    expect((mocks.rpc.mock.calls[0]![1] as Record<string, unknown>).p_logo_path).toBe(upload!.path);
    expect(mocks.removed).toEqual([OLD_LOGO]);
  });

  it("falha da RPC: o logo recém-enviado sai do bucket", async () => {
    mocks.rpcResult = { data: null, error: { message: "site_invalid_headline" } };
    const file = new File([new Uint8Array(await png())], "logo.png", { type: "image/png" });
    const state = await actions.platformSaveAcademySiteAction(
      ACADEMY.slug,
      idle,
      form({ ...content, logo: file }),
    );
    expect(state.message).toBe(translateDbError({ message: "site_invalid_headline" }));
    expect(mocks.removed).toEqual([mocks.uploads[0]!.path]);
  });

  it.each<[string, () => Promise<File>]>([
    ["SVG", async () => new File(["<svg onload='x()'/>"], "logo.svg", { type: "image/svg+xml" })],
    [
      "SVG disfarçado de PNG",
      async () => new File(["<svg onload='x()'/>"], "logo.png", { type: "image/png" }),
    ],
    [
      "JPEG declarado como PNG",
      async () =>
        new File([new Uint8Array(await jpegWithExif())], "logo.png", { type: "image/png" }),
    ],
    [
      "acima de 1 MB",
      async () => new File([new Uint8Array(1024 * 1024 + 1)], "logo.png", { type: "image/png" }),
    ],
  ])("%s: recusado sem enviar nada", async (_name, make) => {
    const state = await actions.platformSaveAcademySiteAction(
      ACADEMY.slug,
      idle,
      form({ ...content, logo: await make() }),
    );
    expect(state.status).toBe("error");
    expect(state.fieldErrors?.logo?.length).toBeGreaterThan(0);
    expect(mocks.uploads).toHaveLength(0);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it.each<[string, Record<string, string>]>([
    ["chamada curta", { headline: "A" }],
    ["WhatsApp sem DDI e DDD", { whatsapp: "999" }],
    ["Instagram com espaço", { instagram: "academia ficticia" }],
    ["e-mail inválido", { contactEmail: "contato" }],
    ["sobre acima de 1.500", { about: "a".repeat(1501) }],
  ])("%s: recusado sem ir ao banco", async (_name, overrides) => {
    const state = await actions.platformSaveAcademySiteAction(
      ACADEMY.slug,
      idle,
      form({ ...content, ...overrides }),
    );
    expect(state.status).toBe("error");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});

describe("prepareSiteLogo", () => {
  it("JPEG: regravado sem EXIF", async () => {
    const input = await jpegWithExif();
    expect(input.includes(Buffer.from("segredo-exif"))).toBe(true);
    const result = await prepareSiteLogo(new Uint8Array(input), "image/jpeg");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.logo).toMatchObject({ contentType: "image/jpeg", ext: "jpg" });
    expect(result.logo.bytes.includes(Buffer.from("segredo-exif"))).toBe(false);
    expect((await sharp(result.logo.bytes).metadata()).exif).toBeUndefined();
  });

  it("PNG continua PNG, com transparência, e encolhe acima de 1200 px", async () => {
    const result = await prepareSiteLogo(new Uint8Array(await png(2400, 600)), "image/png");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const meta = await sharp(result.logo.bytes).metadata();
    expect(meta.format).toBe("png");
    expect(meta.hasAlpha).toBe(true);
    expect(meta.width).toBe(1200);
  });

  it("bytes que não são imagem: recusado", async () => {
    const result = await prepareSiteLogo(new TextEncoder().encode("GIF89a..."), "image/png");
    expect(result.ok).toBe(false);
  });
});
