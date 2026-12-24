import sharp from "sharp";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  PHOTO_ALREADY_THERE_MESSAGE,
  PHOTO_SESSION_ENDED_MESSAGE,
} from "@/lib/students/photo-batch";

// Sprint 11a — a ação de cada foto do lote: a mesma conferência da ficha, sem trocar a foto de quem já
// tem quando a pessoa não pediu, e sem recarregar a tela a cada envio.

const ACADEMY = { id: "11111111-0000-4000-8000-000000000001", name: "Academia", slug: "academia" };
const STUDENT = "a0000000-0000-4000-8000-000000000001";
const PHOTO = "b0000000-0000-4000-8000-000000000001";
const PATH = `${ACADEMY.id}/${STUDENT}/${PHOTO}.jpg`;

const mocks = vi.hoisted(() => ({
  role: "owner",
  current: { data: null, error: null } as {
    data: { photo_path: string | null; archived_at: string | null } | null;
    error: { message: string } | null;
  },
  filters: [] as [string, string][],
  uploads: [] as string[],
  removed: [] as string[],
  previous: null as string | null,
  saved: [] as (string | null)[],
  uploadError: null as { message: string; statusCode?: string } | null,
  signedIn: true,
  rpcError: null as { message: string } | null,
  revalidated: [] as string[],
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({
  revalidatePath: (path: string) => void mocks.revalidated.push(path),
}));
vi.mock("@/lib/auth/session", () => ({
  getCurrentUser: async () => (mocks.signedIn ? { id: "u", email: "", fullName: "" } : null),
}));
vi.mock("@/lib/data/academies", () => ({
  requireAcademy: async () => ({
    academy: ACADEMY,
    membership: { id: "m", role: mocks.role, permissions: [] },
    user: { id: "u", email: "", fullName: "" },
  }),
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => {
    const query = {
      select: () => query,
      eq: (column: string, value: string) => {
        mocks.filters.push([column, value]);
        return query;
      },
      maybeSingle: async () => mocks.current,
    };
    return {
      from: () => query,
      rpc: async (_name: string, { p_path }: { p_path: string | null }) => {
        mocks.saved.push(p_path);
        return { data: mocks.previous, error: mocks.rpcError };
      },
      storage: {
        from: () => ({
          upload: async (path: string) => {
            mocks.uploads.push(path);
            return { error: mocks.uploadError };
          },
          remove: async ([path]: string[]) => {
            mocks.removed.push(path!);
            return { data: [{ name: path }], error: null };
          },
        }),
      },
    };
  },
}));

const { uploadBatchPhotoAction, uploadPhotoAction } = await import("@/features/students/actions");

async function form() {
  const jpeg = await sharp({
    create: { width: 20, height: 20, channels: 3, background: "#123456" },
  })
    .jpeg()
    .toBuffer();
  const formData = new FormData();
  formData.set("photo", new File([new Uint8Array(jpeg)], "foto.jpg", { type: "image/jpeg" }));
  return formData;
}
const batch = async (replace: boolean) =>
  uploadBatchPhotoAction(ACADEMY.slug, STUDENT, PHOTO, replace, await form());

beforeEach(() => {
  Object.assign(mocks, {
    role: "owner",
    current: { data: { photo_path: null, archived_at: null }, error: null },
    saved: [],
    uploadError: null,
    signedIn: true,
    filters: [],
    uploads: [],
    removed: [],
    previous: null,
    rpcError: null,
    revalidated: [],
  });
});

describe("uploadBatchPhotoAction", () => {
  it("grava na pasta da academia da URL e do aluno, sem recarregar a tela", async () => {
    expect(await batch(false)).toMatchObject({ status: "success" });
    expect(mocks.uploads).toEqual([PATH]);
    expect(mocks.filters).toEqual([
      ["academy_id", ACADEMY.id],
      ["id", STUDENT],
    ]);
    expect(mocks.revalidated).toEqual([]);
  });

  it("não troca a foto de quem já tem, e nada chega ao Storage", async () => {
    mocks.current = { data: { photo_path: "antiga.jpg", archived_at: null }, error: null };
    expect(await batch(false)).toEqual({ status: "error", message: PHOTO_ALREADY_THERE_MESSAGE });
    expect(mocks.uploads).toEqual([]);
  });

  it("sem saber se já tem foto, não envia", async () => {
    mocks.current = { data: null, error: { message: "x" } };
    expect(await batch(false)).toMatchObject({ status: "error" });
    expect(mocks.uploads).toEqual([]);
  });

  it("o reenvio reconhece a foto que já chegou, sem gravar de novo", async () => {
    mocks.current = { data: { photo_path: PATH, archived_at: null }, error: null };
    expect(await batch(false)).toMatchObject({ status: "success" });
    expect(await batch(true)).toMatchObject({ status: "success" });
    expect([mocks.uploads, mocks.saved]).toEqual([[], []]);
  });

  it("o arquivo que subiu num envio interrompido é aproveitado", async () => {
    mocks.uploadError = { message: "The resource already exists", statusCode: "409" };
    expect(await batch(false)).toMatchObject({ status: "success" });
    expect(mocks.saved).toEqual([PATH]);
  });

  it("outra pessoa pôs a foto no meio do envio: a dela volta e só a do lote é apagada", async () => {
    mocks.previous = "de-outra-pessoa.jpg";
    expect(await batch(false)).toEqual({ status: "error", message: PHOTO_ALREADY_THERE_MESSAGE });
    expect(mocks.saved).toEqual([PATH, "de-outra-pessoa.jpg"]);
    expect(mocks.removed).toEqual([PATH]);
  });

  it.each([
    ["arquivado", { photo_path: null, archived_at: "2027-01-01T00:00:00Z" }],
    ["de outra academia", null],
  ])("aluno %s não recebe foto, nem com troca pedida", async (_case, data) => {
    mocks.current = { data, error: null };
    expect(await batch(true)).toMatchObject({ status: "error" });
    expect(mocks.uploads).toEqual([]);
  });

  it("sessão acabada volta como resposta, sem redirecionar", async () => {
    mocks.signedIn = false;
    expect(await batch(false)).toEqual({ status: "error", message: PHOTO_SESSION_ENDED_MESSAGE });
    expect(mocks.uploads).toEqual([]);
  });

  it("um nome de arquivo forjado é recusado", async () => {
    const result = await uploadBatchPhotoAction(ACADEMY.slug, STUDENT, "../x", true, await form());
    expect([result.status, mocks.uploads]).toEqual(["error", []]);
  });

  it("troca quando a pessoa pede, e apaga a anterior", async () => {
    mocks.current = { data: { photo_path: "antiga.jpg", archived_at: null }, error: null };
    mocks.previous = "antiga.jpg";
    expect(await batch(true)).toMatchObject({ status: "success" });
    expect(mocks.removed).toEqual(["antiga.jpg"]);
  });

  it("um valor forjado em replace não vale como pedido de troca", async () => {
    mocks.current = { data: { photo_path: "antiga.jpg", archived_at: null }, error: null };
    const result = await uploadBatchPhotoAction(
      ACADEMY.slug,
      STUDENT,
      PHOTO,
      "sim" as unknown as boolean,
      await form(),
    );
    expect(result.message).toBe(PHOTO_ALREADY_THERE_MESSAGE);
  });

  it("menor sem responsável: o banco recusa, e o arquivo enviado sai do Storage", async () => {
    mocks.rpcError = { message: "minor_photo_requires_guardian" };
    expect(await batch(false)).toMatchObject({ status: "error" });
    expect(mocks.removed).toEqual(mocks.uploads);
  });

  it("o financeiro é recusado antes de qualquer leitura", async () => {
    mocks.role = "financial";
    expect(await batch(false)).toMatchObject({ status: "error" });
    expect([mocks.filters, mocks.uploads]).toEqual([[], []]);
  });
});

describe("uploadPhotoAction (ficha)", () => {
  it("continua trocando a foto e recarregando a ficha", async () => {
    mocks.current = { data: { photo_path: "antiga.jpg", archived_at: null }, error: null };
    const result = await uploadPhotoAction(ACADEMY.slug, STUDENT, { status: "idle" }, await form());
    expect(result).toEqual({ status: "success", message: "Foto atualizada." });
    expect(mocks.revalidated).toEqual([`/app/academia/students/${STUDENT}`]);
  });
});
